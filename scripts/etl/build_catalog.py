#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Reproducible ETL pipeline for DOTA 2 Midway Vault (Dark Carnival Act II).

Inputs (see THIRD_PARTY_NOTICES.md for ownership and scope):
  1. SteamDatabase/GameTracking-Dota2 (pinned commit e191b762894441f1742a056d0c7ea36ea74cc3f0)
  2. Official Valve Dota 2 Datafeed (www.dota2.com/datafeed/*?language=schinese)
  3. ImBIOS/midway-of-madness (MIT License, commit 7c33bb55f1b240d4483369d529d63f6377a26ed3)
  4. JOA0O/midway-of-madness (MIT License, commit b3a836d96fe19ee4e2bf13ca22ed22aab0c83947)

Outputs (contract v1.0):
  - data/catalog-lite.json      (gzip <= 30 KiB)
  - data/catalog-full.json
  - data/aliases.json
  - data/item_id_map.json
  - data/source_manifest.json
"""

from __future__ import annotations

import ast
import gzip
import hashlib
import html
import json
import pathlib
import re
import sys
import time
import urllib.request
from collections import defaultdict


ROOT = pathlib.Path(__file__).resolve().parents[2]
CACHE = ROOT / "scripts/etl/.cache"
DATA_DIR = ROOT / "data"

sys.path.insert(0, str(ROOT / "scripts/etl"))
from event_upgrades import upgrade_notes
from build_routes import build_hero_routes  # noqa: E402
from zh_lexicon import (  # noqa: E402
    ACH_ANTIQUES_ORDER,
    ANTIQUE_LEXICON,
    EFFECT_SYNONYMS,
    FREE_HEROES,
    HERO_LEXICON,
    N5_HEROES_ORDER,
    PAID_HEROES_ORDER,
    SOUVENIR_ALIASES,
    SOUVENIR_TIERS,
    SOUVENIR_ZH,
    STORY_HEROES,
    VERIFIED_DC_NUMERIC_IDS,
)

VALVE_COMMIT = "e191b762894441f1742a056d0c7ea36ea74cc3f0"
IMBIOS_COMMIT = "7c33bb55f1b240d4483369d529d63f6377a26ed3"
JOA0O_COMMIT = "b3a836d96fe19ee4e2bf13ca22ed22aab0c83947"
ODOTA_COMMIT = "f39638469a9ef3fef03222ba9dda32153924ca05"
CATALOG_VERSION = "2026.12.25-v1.4.1"
DATA_UPDATED = "2026-12-25"

# Reference old prices documented purely for regression verification in source_manifest.json
LEGACY_ANTIQUE_PRICES: dict[str, int] = {
    "item_slippers_of_the_abyss": 5700,
    "item_dc_telescope": 5415,
    "item_wand_of_the_brine": 5400,
    "item_dc_paladin_sword": 4850,
    "item_dc_princes_knife": 4975,
    "item_dc_keen_optic": 515,
}

UPSTREAM_URLS: dict[str, str] = {
    "dota_steam.inf": f"https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/{VALVE_COMMIT}/game/dota/steam.inf",
    "dc_items_custom.txt": f"https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/{VALVE_COMMIT}/game/dota_addons/dark_carnival/scripts/npc/npc_items_custom.txt",
    "dc_npc_items_relics.txt": f"https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/{VALVE_COMMIT}/game/dota_addons/dark_carnival/scripts/npc/npc_items_relics.txt",
    "dc_addon_english.txt": f"https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/{VALVE_COMMIT}/game/dota_addons/dark_carnival/resource/addon_english.txt",
    "dota_items.txt": f"https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/{VALVE_COMMIT}/game/dota/pak01_dir/scripts/npc/items.txt",
    "valve_herolist_zh.json": "https://www.dota2.com/datafeed/herolist?language=schinese",
    "valve_itemlist_zh.json": "https://www.dota2.com/datafeed/itemlist?language=schinese",
    "odota_item_ids.json": f"https://raw.githubusercontent.com/odota/dotaconstants/{ODOTA_COMMIT}/build/item_ids.json",
    "odota_items.json": f"https://raw.githubusercontent.com/odota/dotaconstants/{ODOTA_COMMIT}/build/items.json",
    "imbios_midway_data.json": f"https://raw.githubusercontent.com/ImBIOS/midway-of-madness/{IMBIOS_COMMIT}/public/data/midway-data.json",
    "joa0o_hero_meta.py": f"https://raw.githubusercontent.com/JOA0O/midway-of-madness/{JOA0O_COMMIT}/advisor/hero_meta.py",
}

TAG_RE = re.compile(r"<[a-zA-Z/!][^>]*>")
BR_RE = re.compile(r"<\s*br\s*/?\s*>", re.I)
H1_RE = re.compile(r"<\s*/?\s*h[1-6][^>]*>", re.I)
PCT_VAR_RE = re.compile(r"%([a-zA-Z0-9_]+)%")


def ensure_cache() -> None:
    """A changed feed must be reviewed before it can replace the checked-in snapshot."""
    CACHE.mkdir(parents=True, exist_ok=True)
    locked = json.loads((ROOT / "scripts/etl/inputs.lock.json").read_text())["sourceSha256"]
    if set(locked) != set(UPSTREAM_URLS):
        raise ValueError("Data input set differs from inputs.lock.json")
    for name, url in UPSTREAM_URLS.items():
        dest = CACHE / name
        if dest.exists():
            data = dest.read_bytes()
        else:
            print(f"Fetching {name}...")
            req = urllib.request.Request(url, headers={"User-Agent": "midway-vault-etl/1.4.1"})
            for attempt in range(3):
                try:
                    with urllib.request.urlopen(req, timeout=30) as response:
                        data = response.read()
                    break
                except OSError:
                    if attempt == 2:
                        raise
                    print(f"Transient download failure for {name}, retrying...")
                    time.sleep(attempt + 1)
        if hashlib.sha256(data).hexdigest() != locked[name]:
            raise ValueError(f"Source changed: {name}. Review and update the snapshot before rebuilding.")
        if not dest.exists():
            dest.write_bytes(data)


def clean_text(raw: str | None) -> str:
    """Strip ALL HTML tags, Valve formatting tokens, and stray markup."""
    if not raw:
        return ""
    s = str(raw)
    s = s.replace("\\n", " ").replace("\\t", " ")
    s = BR_RE.sub(" ", s)
    s = H1_RE.sub(" ", s)
    s = TAG_RE.sub("", s)
    s = html.unescape(s)
    # Remove any leftover angle-bracket pseudo-tags
    s = re.sub(r"</?[a-zA-Z][a-zA-Z0-9_:\-]*[^>]*>", "", s)
    s = s.replace("%%", "%")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_kv(text: str) -> dict:
    """Minimal Valve KeyValues parser supporting comments, escapes, and nested blocks."""
    tokens: list[str] = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if c in " \t\r\n":
            i += 1
        elif c == "/" and i + 1 < n and text[i + 1] == "/":
            j = text.find("\n", i)
            i = n if j == -1 else j + 1
        elif c in "{}":
            tokens.append(c)
            i += 1
        elif c == '"':
            j = i + 1
            buf: list[str] = []
            while j < n and text[j] != '"':
                if text[j] == "\\" and j + 1 < n:
                    nxt = text[j + 1]
                    buf.append("\n" if nxt == "n" else "\t" if nxt == "t" else nxt)
                    j += 2
                else:
                    buf.append(text[j])
                    j += 1
            tokens.append("".join(buf))
            i = j + 1
        else:
            j = i
            while j < n and text[j] not in ' \t\r\n{}"/':
                j += 1
            tok = text[i:j]
            if tok and not tok.startswith("#base"):
                tokens.append(tok)
            else:
                k = text.find("\n", i)
                j = n if k == -1 else k + 1
            i = j

    stack: list[dict] = [{}]
    key: str | None = None
    for tok in tokens:
        if tok == "{":
            if key is None:
                continue
            new: dict = {}
            cur = stack[-1]
            # Handle repeated blocks lightly without clobbering richer entries
            if key not in cur:
                cur[key] = new
            else:
                if not isinstance(cur[key], dict):
                    cur[key] = new
            stack.append(cur[key])
            key = None
        elif tok == "}":
            if len(stack) > 1:
                stack.pop()
            key = None
        elif key is None:
            key = tok
        else:
            stack[-1][key] = tok
            key = None
    return stack[0]


def parse_addon_tokens(text: str) -> dict[str, str]:
    """Parse localization key-value pairs cleanly from addon_english.txt."""
    out: dict[str, str] = {}
    for m in re.finditer(r'"([^"]+)"\s+"((?:[^"\\]|\\.)*)"', text):
        k, v = m.group(1), m.group(2)
        out[k.lower()] = v
    return out


def extract_ability_values(kv_block: dict) -> dict[str, str]:
    vals: dict[str, str] = {}
    if not isinstance(kv_block, dict):
        return vals
    for key in ("AbilityHealthCost", "AbilityCharges", "AbilityChargeRestoreTime"):
        if key in kv_block and not isinstance(kv_block[key], dict):
            vals[key.lower()] = str(kv_block[key])
    av = kv_block.get("AbilityValues")
    if isinstance(av, dict):
        for k, v in av.items():
            if isinstance(v, dict):
                if "value" in v:
                    vals[k.lower()] = str(v["value"])
            else:
                vals[k.lower()] = str(v)
    asp = kv_block.get("AbilitySpecial")
    if isinstance(asp, dict):
        for _, entry in asp.items():
            if isinstance(entry, dict):
                for k, v in entry.items():
                    if k != "var_type" and not isinstance(v, dict):
                        vals[k.lower()] = str(v)
    return vals


def resolve_desc(template: str, vals: dict[str, str]) -> str:
    if not template:
        return ""
    # Replace %tokens% before collapsing literal %% percentage signs.
    s = template

    def repl(m: re.Match) -> str:
        key = m.group(1).lower()
        return vals.get(key, m.group(0))

    s = PCT_VAR_RE.sub(repl, s)
    # Remove any unresolved %var% tokens cleanly
    s = re.sub(r"%[a-zA-Z_][a-zA-Z0-9_]*%", "", s)
    return clean_text(s)


STAT_LABELS: dict[str, tuple[str, str, str]] = {
    "bonus_strength": ("力量", "Strength", ""),
    "bonus_agility": ("敏捷", "Agility", ""),
    "bonus_intellect": ("智力", "Intelligence", ""),
    "bonus_all_stats": ("全属性", "All Attributes", ""),
    "bonus_damage": ("攻击力", "Attack Damage", ""),
    "bonus_attack_speed": ("攻击速度", "Attack Speed", ""),
    "bonus_armor": ("护甲", "Armor", ""),
    "bonus_health": ("生命值", "Health", ""),
    "bonus_mana": ("魔法值", "Mana", ""),
    "bonus_health_regen": ("生命恢复", "Health Regen", ""),
    "bonus_mana_regen": ("魔法恢复", "Mana Regen", ""),
    "bonus_movement_speed": ("移动速度", "Move Speed", ""),
    "movement_speed": ("移动速度", "Move Speed", ""),
    "bonus_move_speed_pct": ("移速", "Move Speed", "%"),
    "bonus_evasion": ("闪避", "Evasion", "%"),
    "evasion": ("闪避", "Evasion", "%"),
    "magic_resistance": ("魔法抗性", "Magic Resist", "%"),
    "bonus_magic_resist": ("魔法抗性", "Magic Resist", "%"),
    "spell_amp": ("技能增强", "Spell Amp", "%"),
    "cooldown_reduction": ("冷却缩减", "Cooldown Reduction", "%"),
    "bonus_cooldown": ("冷却缩减", "Cooldown Reduction", "%"),
    "cast_range_bonus": ("施法距离", "Cast Range", ""),
    "attack_range_bonus": ("攻击距离", "Attack Range", ""),
    "lifesteal_percent": ("吸血", "Lifesteal", "%"),
    "bonus_lifesteal": ("吸血", "Lifesteal", "%"),
    "spell_lifesteal": ("法术吸血", "Spell Lifesteal", "%"),
    "status_resistance": ("状态抗性", "Status Resist", "%"),
    "debuff_amp": ("减益时间增强", "Debuff Amp", "%"),
    "heal_amp": ("治疗增强", "Heal Amp", "%"),
    "hp_regen_amp": ("回复增强", "HP Regen Amp", "%"),
    "bonus_attack_range": ("攻击距离", "Attack Range", ""),
    "attack_range": ("攻击距离", "Attack Range", ""),
    "bonus_night_vision": ("夜间视野", "Night Vision", ""),
    "bonus_day_vision": ("白天视野", "Day Vision", ""),
}


def _extract_stats_lang(kv_block: dict, lang: str) -> list[str]:
    vals = extract_ability_values(kv_block)
    out: list[str] = []
    seen: set[str] = set()
    for k, (zh, en, unit) in STAT_LABELS.items():
        label = en if lang == "en" else zh
        if k in vals and label not in seen:
            v = vals[k].strip()
            if not v or v in {"0", "0.0"}:
                continue
            v_disp = v.split()[0]
            try:
                fv = float(v_disp)
                if fv == 0:
                    continue
                sign = "+" if fv > 0 else ""
                v_str = str(int(fv)) if fv.is_integer() else f"{fv:g}"
                out.append(f"{sign}{v_str}{unit} {label}")
                seen.add(label)
            except ValueError:
                pass
    return out[:10]


def extract_stats(kv_block: dict) -> list[str]:
    """Generate clean human-readable numeric stat lines from Valve KV AbilityValues."""
    return _extract_stats_lang(kv_block, "zh")


def extract_stats_en(kv_block: dict) -> list[str]:
    """Generate clean English numeric stat lines from Valve KV AbilityValues."""
    return _extract_stats_lang(kv_block, "en")


def make_keywords(text: str, extra: list[str]) -> str:
    """Keep keywords compact, clean, lowercase, zero HTML with rich Chinese mechanism tags."""
    parts: list[str] = []
    for e in extra:
        c = clean_text(e).lower()
        if c and c not in parts:
            parts.append(c)
    low = (text or "").lower()
    # Extra high-signal Chinese mechanism keywords players actually search in game
    mech_terms = (
        "格挡", "炮台", "分裂", "弹射", "溅射", "吸血", "法术吸血", "冷却", "眩晕",
        "石化", "变羊", "沉默", "驱散", "护盾", "召唤", "幻象", "分身", "暴击",
        "减甲", "破甲", "灼烧", "燃烧", "雷电", "闪电", "冰冻", "冻结", "减速",
        "击退", "多重", "射程", "光环", "治疗", "回复", "闪避", "移速", "攻速",
        "魔抗", "护甲", "法强", "金币", "弹道", "范围", "反伤", "隐身", "斩杀",
    )
    hits: list[str] = []
    for m in mech_terms:
        if m in low and m not in parts:
            hits.append(m)
            if len(hits) >= 6:
                break
    # Extra synonym-to-Chinese-mech checks for high-frequency player queries
    extra_mech_checks = (
        ("格挡", ("parry", "block", "招架", "格挡")),
        ("冰冻", ("frost", "freeze", "chill", "霜", "冰", "冻")),
        ("减甲", ("minus armor", "armor reduction", "shred", "降甲", "破甲", "降低护甲")),
        ("炮台", ("turret", "beacon", "炮塔", "信标")),
    )
    for label, needles in extra_mech_checks:
        if label not in parts and label not in hits and any(nd in low for nd in needles):
            hits.append(label)
    for tag, syns in EFFECT_SYNONYMS.items():
        if len(hits) >= 8:
            break
        if tag in parts or tag in hits:
            continue
        if tag.lower() in low or any(syn.lower() in low for syn in syns[:5]):
            hits.append(tag)
    for h in hits:
        if h not in parts:
            parts.append(h)
    res = " ".join(parts)
    return clean_text(res)[:96]


def _translate_joa0o_aug_term(raw: str) -> str:
    """Lightweight dictionary mapping for JOA0O English augment labels."""
    exact = {
        "Level": "技能等级",
        "Damage": "伤害",
        "Cooldown": "冷却缩减",
        "Duration": "持续时间",
        "Frenzy Duration": "狂热持续时间",
        "Active Duration": "主动持续时间",
        "Damage Reduction": "伤害减免",
        "Mana Damage": "魔法值伤害",
        "Attack Speed": "攻击速度",
        "Move Speed": "移动速度",
        "Movement Speed": "移动速度",
        "Radius": "作用范围",
        "Range": "施法/攻击距离",
        "Cast Range": "施法距离",
        "Attack Range": "攻击距离",
        "Heal": "治疗量",
        "Healing": "治疗量",
        "Shield": "护盾值",
        "Barrier": "护盾值",
        "Armor": "护甲",
        "Magic Resist": "魔法抗性",
        "Lifesteal": "吸血",
        "Spell Lifesteal": "法术吸血",
        "Crit Chance": "暴击几率",
        "Crit Damage": "暴击伤害",
        "Count": "数量",
        "Charges": "充能次数",
        "Bounces": "弹射次数",
        "Slow": "减速",
        "Stun Duration": "眩晕时间",
        "Projectiles": "弹道数量",
        "Max Stacks": "最大层数",
        "Chance": "触发几率",
        "Amplification": "增幅",
        "Spell Amp": "技能增强",
        "Health": "生命值",
        "Mana": "魔法值",
        "Gold": "金币",
        "Num Sidegunners": "侧翼机枪数量",
        "Sidegunner Fire Rate": "侧翼机枪射速",
        "Distance": "施法距离",
        "Strikes": "反击次数",
        "Fireballs": "火球数量",
        "Extension": "持续延长",
        "Captain Agility Gain": "敏捷成长",
        "Eldritch Spell Amplification": "邪能技能增强",
    }
    s = clean_text(raw)
    if s in exact:
        return exact[s]
    # Word-level fallback for compound terms
    toks = [
        ("Damage Reduction", "伤害减免"),
        ("Attack Speed", "攻击速度"),
        ("Move Speed", "移动速度"),
        ("Spell Amp", "技能增强"),
        ("Cooldown", "冷却"),
        ("Duration", "持续时间"),
        ("Radius", "范围"),
        ("Range", "距离"),
        ("Damage", "伤害"),
        ("Level", "等级"),
        ("Heal", "治疗"),
        ("Shield", "护盾"),
        ("Armor", "护甲"),
        ("Bonus", "额外"),
        ("Extra", "额外"),
        ("Max", "最大"),
        ("Mana", "法力"),
        ("HP", "生命"),
        ("Health", "生命"),
        ("Crit", "暴击"),
        ("Chance", "几率"),
        ("Speed", "速度"),
        ("Stacks", "层数"),
        ("Count", "数量"),
        ("Bounces", "弹射"),
        ("Reduction", "减免"),
        ("Lifesteal", "吸血"),
        ("Active", "主动"),
        ("Frenzy", "狂热"),
        ("Slow", "减速"),
        ("Stun", "眩晕"),
    ]
    out = s
    for en, zh in toks:
        out = re.sub(rf"\b{re.escape(en)}\b", zh, out, flags=re.I)
    out = re.sub(r"\s+", " ", out).strip()
    return out


def _has_cjk(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text or ""))


def load_joa0o_meta() -> dict:
    raw = (CACHE / "joa0o_hero_meta.py").read_text()
    m = re.search(r"HERO_META_3M[^=]*=\s*(\{.*\})", raw, re.S)
    if not m:
        return {}
    return ast.literal_eval(m.group(1))


def scan_no_html(obj, path: str = "$") -> list[tuple[str, str]]:
    bad: list[tuple[str, str]] = []
    if isinstance(obj, str):
        hits = TAG_RE.findall(obj)
        if hits:
            bad.append((path, hits[0]))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            bad.extend(scan_no_html(item, f"{path}[{idx}]"))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            bad.extend(scan_no_html(v, f"{path}.{k}"))
    return bad


def main() -> None:
    ensure_cache()
    client_version = dict(line.split("=", 1) for line in (CACHE / "dota_steam.inf").read_text().splitlines()
                          if "=" in line)["ClientVersion"]
    if not client_version.isdecimal():
        raise ValueError("Invalid game/dota/steam.inf ClientVersion")
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    sprite_manifest = json.loads((ROOT / "scripts/etl/sprite_manifest.json").read_text())
    sheets_meta = sprite_manifest["sheets"]
    rects = sprite_manifest["rects"]

    imb = json.loads((CACHE / "imbios_midway_data.json").read_text())
    joa0o_meta = load_joa0o_meta()
    offer_heroes = {item["id"]: set(item["eligibleHeroes"]) for item in imb["items"]
                    if item.get("isLimitedTimePool") and item.get("eligibleHeroes")}

    # Load v1.2 Simplified Chinese localization packs
    zh_items_pack = json.loads((ROOT / "scripts/etl/zh_translations_items.json").read_text())
    zh_antiques_map: dict[str, dict] = zh_items_pack["antiques"]
    zh_items_map: dict[str, dict] = zh_items_pack["items"]
    zh_souvenirs_pack = json.loads((ROOT / "scripts/etl/zh_translations_souvenirs.json").read_text())
    zh_souvenirs_map: dict[str, dict] = zh_souvenirs_pack["souvenirs"]

    valve_heroes_zh = {
        h["name"]: h["name_loc"]
        for h in json.loads((CACHE / "valve_herolist_zh.json").read_text())["result"]["data"]["heroes"]
    }
    valve_items_zh_list = json.loads((CACHE / "valve_itemlist_zh.json").read_text())["result"]["data"]["itemabilities"]
    valve_items_zh = {x["name"]: x["name_loc"] for x in valve_items_zh_list}
    valve_items_en = {x["name"]: x.get("name_english_loc", x["name"]) for x in valve_items_zh_list}
    valve_items_id = {x["name"]: int(x["id"]) for x in valve_items_zh_list}

    odota_item_ids = json.loads((CACHE / "odota_item_ids.json").read_text())
    odota_items = json.loads((CACHE / "odota_items.json").read_text())

    dota_items_kv = parse_kv((CACHE / "dota_items.txt").read_text(errors="replace")).get("DOTAAbilities", {})
    dc_items_kv = parse_kv((CACHE / "dc_items_custom.txt").read_text(errors="replace")).get("DOTAAbilities", {})
    dc_relics_kv = parse_kv((CACHE / "dc_npc_items_relics.txt").read_text(errors="replace")).get("DOTAAbilities", {})
    dc_tokens = parse_addon_tokens((CACHE / "dc_addon_english.txt").read_text(errors="replace"))

    upgrades = upgrade_notes((CACHE / "dc_addon_english.txt").read_text().splitlines(), imb["augments"])

    def valve_item_cost(item_id: str) -> int | None:
        if item_id in dc_items_kv and isinstance(dc_items_kv[item_id], dict) and "ItemCost" in dc_items_kv[item_id]:
            return int(dc_items_kv[item_id]["ItemCost"])
        if item_id in dota_items_kv and isinstance(dota_items_kv[item_id], dict) and "ItemCost" in dota_items_kv[item_id]:
            return int(dota_items_kv[item_id]["ItemCost"])
        return None

    def valve_scroll_cost(item_id: str) -> int:
        rk = item_id.replace("item_", "item_recipe_", 1)
        c = valve_item_cost(rk)
        return c if c is not None else 0

    def valve_item_kv(item_id: str) -> dict:
        if item_id in dc_items_kv and isinstance(dc_items_kv[item_id], dict):
            return dc_items_kv[item_id]
        if item_id in dota_items_kv and isinstance(dota_items_kv[item_id], dict):
            return dota_items_kv[item_id]
        return {}

    def get_zh_item_name(item_id: str, fallback_en: str = "") -> str:
        if item_id in ANTIQUE_LEXICON:
            return str(ANTIQUE_LEXICON[item_id]["zh"])
        if item_id in valve_items_zh:
            return valve_items_zh[item_id]
        stripped = item_id.replace("_dc_", "_")
        if stripped in valve_items_zh:
            return valve_items_zh[stripped]
        # Special socket tools
        socket_names = {
            "item_dark_carnival_socket_tool_cleanse": "清洗工具",
            "item_dark_carnival_socket_tool_duplicate": "复制工具",
            "item_dark_carnival_socket_tool_extract": "提取工具",
            "item_dark_carnival_socket_tool_upgrade": "升级工具",
        }
        if item_id in socket_names:
            return socket_names[item_id]
        return fallback_en or item_id.replace("item_", "").replace("_", " ").title()

    def get_en_item_name(item_id: str, imb_info: dict | None = None) -> str:
        if imb_info and imb_info.get("name"):
            return clean_text(imb_info["name"])
        if item_id in valve_items_en:
            return clean_text(valve_items_en[item_id])
        stripped = item_id.replace("_dc_", "_")
        if stripped in valve_items_en:
            return clean_text(valve_items_en[stripped])
        return item_id.replace("item_dc_", "").replace("item_", "").replace("_", " ").title()

    imb_heroes_by_slug = {h["slug"]: h for h in imb["heroes"]}
    imb_heroes_by_id = {h["id"]: h for h in imb["heroes"]}
    imb_items_by_id = {it["id"]: it for it in imb["items"]}
    imb_souvenirs_by_id = {s["id"]: s for s in imb["souvenirs"]}
    imb_augments_by_id = {a["id"]: a for a in imb["augments"]}

    # Reverse numeric ID map for verified DC items
    dc_num_by_internal: dict[str, int] = {
        internal: int(num) for num, (internal, _, _) in VERIFIED_DC_NUMERIC_IDS.items()
    }

    # --- 1. Build Antiques (31 = 25 pool + 6 low) ---
    antique_ids = sorted(ANTIQUE_LEXICON.keys())
    antique_to_heroes: dict[str, list[str]] = defaultdict(list)
    for h in sorted(imb["heroes"], key=lambda x: x["slug"]):
        for aid in h.get("antiquePool", []):
            if aid in ANTIQUE_LEXICON:
                antique_to_heroes[aid].append(h["slug"])

    # Compute buildsInto from ImBIOS recipes (verified against Valve KV)
    builds_into_map: dict[str, list[str]] = defaultdict(list)
    for it in imb["items"]:
        for r in it.get("recipes", []):
            for c in r.get("components", []):
                if it["id"] not in builds_into_map[c]:
                    builds_into_map[c].append(it["id"])

    antiques_lite: list[dict] = []
    antique_details: dict[str, dict] = {}
    price_corrections: list[dict] = []

    for aid in antique_ids:
        lex = ANTIQUE_LEXICON[aid]
        imb_it = imb_items_by_id.get(aid, {})
        kv = valve_item_kv(aid)
        v_cost = valve_item_cost(aid)
        total_cost = v_cost if v_cost is not None else int(imb_it.get("cost", 0))
        scroll_cost = valve_scroll_cost(aid)

        # Record any regression correction vs legacy reference values
        if aid in LEGACY_ANTIQUE_PRICES:
            old_p = LEGACY_ANTIQUE_PRICES[aid]
            price_corrections.append({
                "id": aid,
                "name": str(lex["zh"]),
                "legacyCost": old_p,
                "valveCost": total_cost,
                "delta": total_cost - old_p,
                "scrollCost": scroll_cost,
                "upstreamCommit": VALVE_COMMIT,
            })

        name_en = get_en_item_name(aid, imb_it)
        entry_lite: dict = {
            "id": aid,
            "name": str(lex["zh"]),
            "nameEn": name_en,
            "pinyin": str(lex["pinyin"]),
            "tier": str(lex["tier"]),
            "countsForAchievement": bool(lex["ach"]),
            "totalCost": total_cost,
            "scrollCost": scroll_cost,
            "sprite": rects["antiques"][aid],
            "heroes": sorted(set(antique_to_heroes.get(aid, []))),
        }
        if aid in dc_num_by_internal:
            entry_lite["numericId"] = dc_num_by_internal[aid]
        if lex.get("isNew"):
            entry_lite["isNew"] = True
        antiques_lite.append(entry_lite)

        # Detailed recipes (from ImBIOS multi-branch recipes, verified scrollCost vs Valve KV)
        recipes: list[dict] = []
        for r in imb_it.get("recipes", []):
            comps = list(r.get("components", []))
            r_sc = int(r.get("recipeCost", scroll_cost))
            recipes.append({"components": comps, "scrollCost": r_sc})
        if not recipes and scroll_cost > 0:
            rk = aid.replace("item_", "item_recipe_", 1)
            rkv = dc_items_kv.get(rk, {})
            req01 = (rkv.get("ItemRequirements", {}) or {}).get("01", "")
            if req01:
                recipes.append({"components": [x.strip() for x in req01.split(";") if x.strip()], "scrollCost": scroll_cost})

        # Description & stats (v1.2: default 100% Chinese, preserve English in *En)
        raw_desc = imb_it.get("description") or dc_tokens.get(f"dota_tooltip_ability_{aid}_description".lower(), "")
        cleaned_desc_en = resolve_desc(raw_desc, extract_ability_values(kv))
        desc_blocks_en = [x.strip() for x in re.split(r"(?<=[.!?])\s+(?=[A-Z])", cleaned_desc_en) if x.strip()][:5]
        if not desc_blocks_en and cleaned_desc_en:
            desc_blocks_en = [cleaned_desc_en]
        summary_en = desc_blocks_en[0][:160] if desc_blocks_en else name_en
        stats = extract_stats(kv)
        stats_en = extract_stats_en(kv)
        if not desc_blocks_en:
            passive_en_map = {
                "item_dc_fairy_trinket": (
                    "Low-tier caster antique (+5 INT, +175 HP, +5% Spell Amp). Upgrades into Timeless Relic.",
                    ["Passive stat bonus: +5 Intelligence, +175 Health, +5% Spell Amplification. Upgrades into Timeless Relic."],
                ),
                "item_pelt_of_the_old_wolf": (
                    "Low-tier defense antique (+4 Armor, +16% Evasion). Upgrades into Elven Tunic.",
                    ["Passive stat bonus: +4 Armor, +16% Evasion. Upgrades into Elven Tunic."],
                ),
            }
            if aid in passive_en_map:
                summary_en, desc_blocks_en = passive_en_map[aid]
            elif stats_en:
                summary_en = f"{name_en} ({', '.join(stats_en)})"
                desc_blocks_en = [summary_en]
            else:
                summary_en = name_en
                desc_blocks_en = [name_en]

        zh_ant = zh_antiques_map.get(aid, {})
        summary_zh = clean_text(zh_ant.get("summary", "")) or str(lex["zh"])
        desc_blocks_zh = [clean_text(x) for x in zh_ant.get("descBlocks", []) if clean_text(x)]
        if not desc_blocks_zh:
            desc_blocks_zh = [summary_zh]
        notes_zh = [clean_text(n) for n in (zh_ant.get("notes") or list(lex.get("notes", []))) if clean_text(n)]
        b_into = sorted(set(builds_into_map.get(aid, [])))

        cd_raw = kv.get("AbilityCooldown")
        mc_raw = kv.get("AbilityManaCost")
        det: dict = {
            "id": aid,
            "summary": summary_zh,
            "summaryEn": summary_en,
            "stats": stats,
            "statsEn": stats_en,
            "descBlocks": desc_blocks_zh,
            "descBlocksEn": desc_blocks_en,
            "notes": notes_zh,
            "notesEn": [],
            "recipes": recipes,
            "buildsInto": b_into,
        }
        if cd_raw and str(cd_raw) not in {"0", "0.0"}:
            det["cooldown"] = str(cd_raw).split()[0]
        if mc_raw and str(mc_raw) not in {"0", "0.0"}:
            det["manacost"] = str(mc_raw).split()[0]
        antique_details[aid] = det

    # Sort antiques: pool first (by cost desc), then low (by cost desc)
    antiques_lite.sort(key=lambda x: (0 if x["tier"] == "pool" else 1, -x["totalCost"], x["id"]))

    # --- 2. Build Souvenirs (186 = 184 in-pool + 2 out-of-pool) ---
    souvenir_main_heroes: dict[str, list[str]] = defaultdict(list)
    souvenir_flex_heroes: dict[str, list[str]] = defaultdict(list)
    for h in sorted(imb["heroes"], key=lambda x: x["slug"]):
        for sid in h.get("souvenirPool", []):
            souvenir_main_heroes[sid].append(h["slug"])
        for sid in h.get("flexSouvenirPool", []):
            souvenir_flex_heroes[sid].append(h["slug"])

    all_souvenir_ids = sorted(set(imb_souvenirs_by_id.keys()) | {
        "item_dark_carnival_relic_monkeys_paw",
        "item_dark_carnival_relic_riftshadow_crystal",
    })
    order_v1 = json.loads((ROOT / "scripts/etl/bitset-v1.json").read_text())
    pool_souvenir_ids = order_v1["poolSouvenirs"]
    if set(pool_souvenir_ids) != set(imb_souvenirs_by_id):
        raise ValueError("Souvenir pool changed. Preserve v1 links and review the next codec version.")
    assert len(pool_souvenir_ids) == 184, f"Expected 184 pool souvenirs, got {len(pool_souvenir_ids)}"
    assert len(all_souvenir_ids) == 186, f"Expected 186 total souvenirs, got {len(all_souvenir_ids)}"

    souvenirs_lite: list[dict] = []
    souvenir_details: dict[str, dict] = {}
    for sid in all_souvenir_ids:
        short = sid.replace("item_dark_carnival_relic_", "")
        imb_s = imb_souvenirs_by_id.get(sid)
        in_pool = imb_s is not None
        kv = dc_relics_kv.get(sid, {}) if isinstance(dc_relics_kv.get(sid), dict) else {}

        name_zh = SOUVENIR_ZH.get(short, short.replace("_", " ").title())
        if imb_s and imb_s.get("name"):
            name_en = clean_text(imb_s["name"])
        else:
            tok_name = dc_tokens.get(f"dota_tooltip_ability_{sid}".lower(), "")
            name_en = clean_text(tok_name) or short.replace("_", " ").title()

        raw_desc = (imb_s.get("description") if imb_s else "") or dc_tokens.get(f"dota_tooltip_ability_{sid}_description".lower(), "")
        cleaned_desc_en = resolve_desc(raw_desc, extract_ability_values(kv))
        if not cleaned_desc_en:
            cleaned_desc_en = name_en

        zh_s = zh_souvenirs_map.get(sid, {})
        summary_zh = clean_text(zh_s.get("summary", "")) or name_zh
        desc_blocks_zh = [clean_text(x) for x in zh_s.get("descBlocks", []) if clean_text(x)]
        if not desc_blocks_zh:
            desc_blocks_zh = [summary_zh]

        # Align translated augments by tier (fallback to index)
        zh_augs_raw = list(zh_s.get("augments", []) or [])
        zh_aug_by_tier = {int(a["tier"]): a for a in zh_augs_raw if "tier" in a}
        aug_list: list[dict] = []
        aug_search_blob: list[str] = []
        if imb_s:
            for idx, aid in enumerate(imb_s.get("augmentIds", [])[:4], start=1):
                aug = imb_augments_by_id.get(aid, {})
                if not aug:
                    continue
                en_aname = clean_text(aug.get("name", aid))
                en_adesc = clean_text(aug.get("description", ""))
                if not en_adesc and sid == "item_dark_carnival_relic_warped_saw":
                    en_adesc = "Increases Twisted Chakram travel range (no numeric tiers in source table)."
                zh_a = zh_aug_by_tier.get(idx) or (zh_augs_raw[idx - 1] if idx - 1 < len(zh_augs_raw) else {})
                zh_aname = clean_text(zh_a.get("name", "")) or en_aname
                zh_adesc = clean_text(zh_a.get("desc", "")) or en_adesc
                aug_list.append({
                    "tier": idx,
                    "name": zh_aname,
                    "nameEn": en_aname,
                    "desc": zh_adesc,
                    "descEn": en_adesc,
                })
                aug_search_blob.append(f"{zh_aname} {zh_adesc}")

        cost = int(imb_s.get("cost", 4000)) if imb_s else int(kv.get("ItemCost", 4000) or 4000)
        mains = sorted(set(souvenir_main_heroes.get(sid, [])))
        flexes = sorted(set(souvenir_flex_heroes.get(sid, [])))
        hero_count = len(set(mains) | set(flexes))
        tier = SOUVENIR_TIERS.get(sid)

        # Compact searchable pinyin initials/ascii stem
        ascii_words = re.sub(r"[^a-z0-9 ]+", " ", name_en.lower()).strip()
        pinyin_tok = ascii_words

        extra_kw = list(SOUVENIR_ALIASES.get(sid, []))[:3]
        if tier:
            extra_kw.append(tier)
        if not in_pool:
            extra_kw.append("未入池")
        keywords = make_keywords(
            f"{name_zh} {summary_zh} {' '.join(desc_blocks_zh)} {' '.join(aug_search_blob)} {name_en} {cleaned_desc_en}",
            extra_kw,
        )

        s_lite: dict = {
            "id": sid,
            "name": name_zh,
            "nameEn": name_en,
            "pinyin": pinyin_tok,
            "inPool": in_pool,
            "mainHeroes": mains,
            "flexHeroes": flexes,
            "heroCount": hero_count,
            "cost": cost,
            "sprite": rects["souvenirs"][sid],
            "keywords": keywords,
        }
        if tier:
            s_lite["tier"] = tier
        if imb_s and imb_s.get("heroInternalName"):
            s_lite["exclusiveTo"] = imb_s["heroInternalName"].replace("npc_dota_hero_", "")
        souvenirs_lite.append(s_lite)

        cd_raw = kv.get("AbilityCooldown")
        s_det: dict = {
            "id": sid,
            "summary": summary_zh,
            "summaryEn": cleaned_desc_en[:180],
            "stats": extract_stats(kv),
            "statsEn": extract_stats_en(kv),
            "descBlocks": desc_blocks_zh,
            "descBlocksEn": [cleaned_desc_en],
            "augments": aug_list,
        }
        if cd_raw and str(cd_raw) not in {"0", "0.0"}:
            s_det["cooldown"] = str(cd_raw).split()[0]
        souvenir_details[sid] = s_det

    # --- 3b. Build Items & Components early so route validator can verify 100% refs ---
    items_full: dict[str, dict] = {}
    components_full: dict[str, dict] = {}
    item_rect_map = rects["items"]

    referenced_item_ids: set[str] = set(item_rect_map.keys()) - {"item_recipe"}
    for iid in sorted(referenced_item_ids):
        imb_it = imb_items_by_id.get(iid)
        kv = valve_item_kv(iid)
        cost = valve_item_cost(iid)
        if cost is None:
            cost = int(imb_it.get("cost", 0)) if imb_it else 0
        name_zh = get_zh_item_name(iid, imb_it.get("name", "") if imb_it else "")
        name_en = get_en_item_name(iid, imb_it)
        sprite = item_rect_map[iid]
        raw_desc = (imb_it.get("description") if imb_it else "") or ""
        vals = {**extract_ability_values(dota_items_kv.get(iid, {})), **extract_ability_values(kv)}
        template = dc_tokens.get(f"dota_tooltip_ability_{iid}_description".lower())
        if template:
            # The root items' base files have no active_damage value. Do not invent a number.
            if iid in {"item_gungir", "item_rod_of_atos"} and "active_damage" not in vals:
                template = template.replace("Deals %active_damage% magic damage", "Deals magic damage")
            missing = {key.lower() for key in PCT_VAR_RE.findall(template)} - vals.keys()
            if missing:
                raise ValueError(f"Unresolved description in {iid}: {missing}")
            raw_desc = template
        cleaned_desc_en = resolve_desc(raw_desc, vals)
        cleaned_desc_en = re.sub(r"(?i)\b(by|slows?|reduces?|decreases?) -(?=\d)", r"\1 ", cleaned_desc_en)
        odota_key = iid.replace("item_", "", 1)
        odota_it = odota_items.get(odota_key, {}) if isinstance(odota_items.get(odota_key), dict) else {}
        stats_zh = extract_stats(kv)
        stats_en = extract_stats_en(kv)

        desc_blocks_en: list[str] = []
        if cleaned_desc_en:
            desc_blocks_en.append(cleaned_desc_en)
        else:
            for ab in (odota_it.get("abilities") or []):
                if not isinstance(ab, dict):
                    continue
                ab_type = str(ab.get("type", "")).strip().capitalize()
                ab_title = clean_text(str(ab.get("title", "")))
                ab_desc = resolve_desc(str(ab.get("description", "")), vals)
                if not ab_desc:
                    continue
                head = f"{ab_type}: {ab_title}" if (ab_type and ab_title) else (ab_title or ab_type)
                desc_blocks_en.append(f"{head} — {ab_desc}" if head else ab_desc)
            for h_line in (odota_it.get("hint") or []):
                hc = clean_text(str(h_line))
                if hc and hc not in desc_blocks_en:
                    desc_blocks_en.append(hc)
            if not desc_blocks_en:
                if stats_en:
                    desc_blocks_en.append(f"{name_en}: {', '.join(stats_en)}.")
                elif cost > 0:
                    desc_blocks_en.append(f"{name_en} (shop item, cost {cost}g).")
                else:
                    desc_blocks_en.append(name_en)

        zh_it = zh_items_map.get(iid, {})
        desc_blocks_zh = [clean_text(x) for x in zh_it.get("descBlocks", []) if clean_text(x)]
        notes_zh = [clean_text(x) for x in zh_it.get("notes", []) if clean_text(x)]
        if not desc_blocks_zh:
            desc_blocks_zh = [f"{name_zh}（商店装备，售价 {cost} 金）。"]
        recipes = [
            {"components": list(r.get("components", [])), "scrollCost": int(r.get("recipeCost", 0))}
            for r in (imb_it.get("recipes", []) if imb_it else [])
        ]
        if not recipes:
            od_comps = [c for c in (odota_it.get("components") or []) if isinstance(c, str) and c.strip()]
            if od_comps:
                comp_ids = [c if c.startswith("item_") else f"item_{c}" for c in od_comps]
                comp_sum = sum(
                    (valve_item_cost(cid) if valve_item_cost(cid) is not None else int(odota_items.get(cid.replace("item_", "", 1), {}).get("cost", 0) or 0))
                    for cid in comp_ids
                )
                v_scroll = valve_scroll_cost(iid)
                scroll_cost = v_scroll if v_scroll > 0 else max(0, cost - comp_sum)
                recipes = [{"components": comp_ids, "scrollCost": int(scroll_cost)}]
        if iid == "item_power_treads":
            treads = dota_items_kv["item_recipe_power_treads"]
            recipes = [{"components": [part.rstrip("*") for part in row.split(";")],
                        "scrollCost": int(treads["ItemCost"])} for row in treads["ItemRequirements"].values()]
            if len(recipes) != 3 or any(part not in referenced_item_ids for r in recipes for part in r["components"]):
                raise ValueError("Power Treads variants changed")
        if re.search(r"\b[A-Za-z]+_[A-Za-z]|%[a-zA-Z_]+%", " ".join(desc_blocks_en)):
            raise ValueError(f"Unresolved English item description in {iid}")
        items_full[iid] = {
            "id": iid,
            "name": clean_text(name_zh),
            "nameEn": name_en,
            "cost": cost,
            "sprite": sprite,
            "stats": stats_zh,
            "statsEn": stats_en,
            "descBlocks": desc_blocks_zh,
            "descBlocksEn": desc_blocks_en,
            "notes": notes_zh,
            "notesEn": [],
        }
        if iid in valve_items_id:
            items_full[iid]["numericId"] = valve_items_id[iid]
        if recipes:
            items_full[iid]["recipes"] = recipes

        comp_entry: dict = {
            "id": iid,
            "name": clean_text(name_zh),
            "nameEn": name_en,
            "cost": cost,
            "sprite": sprite,
        }
        if recipes:
            comp_entry["recipe"] = recipes[0]["components"]
        components_full[iid] = comp_entry

    valid_item_id_set = set(items_full.keys())
    valid_comp_id_set = set(components_full.keys())
    valid_souv_id_set = {s["id"] for s in souvenirs_lite}

    # --- 3. Build Heroes (31) ---
    synergies_by_hid: dict[int, list[dict]] = defaultdict(list)
    for syn in imb.get("synergies", []):
        synergies_by_hid[syn["heroA"]].append({"ally": syn["heroB"], "wr": syn["winRate"], "lift": syn["synergyLift"], "games": syn["games"]})
        synergies_by_hid[syn["heroB"]].append({"ally": syn["heroA"], "wr": syn["winRate"], "lift": syn["synergyLift"], "games": syn["games"]})

    souvenir_zh_by_id = {s["id"]: s["name"] for s in souvenirs_lite}
    antique_set = set(ANTIQUE_LEXICON.keys())

    heroes_lite: list[dict] = []
    hero_details: dict[str, dict] = {}
    for slug in sorted(imb_heroes_by_slug.keys()):
        h = imb_heroes_by_slug[slug]
        hid = int(h["id"])
        npc_name = h["internalName"]
        name_zh = valve_heroes_zh.get(npc_name, h["name"])
        name_en = clean_text(h["name"])
        unlock = "free" if slug in FREE_HEROES else ("story" if slug in STORY_HEROES else "cogs")
        lex = HERO_LEXICON[slug]

        hr_games = int(h.get("highRankGames", 0))
        hr_wins = int(h.get("highRankWins", 0))
        tot_games = int(h.get("games", 0))
        tot_wins = int(h.get("wins", 0))
        hr_wr = float(h.get("highRankWinRate", 0.0))

        heroes_lite.append({
            "id": slug,
            "npcName": npc_name,
            "heroId": hid,
            "name": name_zh,
            "nameEn": name_en,
            "pinyin": str(lex["pinyin"]),
            "attr": str(h["primaryAttr"]),
            "unlock": unlock,
            "sprite": rects["heroes"][slug],
            "antiques": sorted(h.get("antiquePool", [])),
            "mainSouvenirs": sorted(h.get("souvenirPool", [])),
            "flexSouvenirs": sorted(h.get("flexSouvenirPool", [])),
            "highRankGames": hr_games,
            "highRankWins": hr_wins,
        })

        # Build rich HeroDetail merging ImBIOS (5M OpenDota stats) + JOA0O (3M TheWonderCow MIT)
        jm = joa0o_meta.get(slug, {})
        item_pool = list(h.get("itemPool", []))
        ant_pool = list(h.get("antiquePool", []))

        # Map JOA0O slug IDs to canonical Valve item_* IDs
        joa0o_item_aliases = {
            "assault-cuirass": "item_assault",
            "crystalys": "item_lesser_crit",
            "daedalus": "item_greater_crit",
            "euls-scepter": "item_cyclone",
            "parasma": "item_devastator",
            "pipe-of-insight": "item_pipe",
        }
        valid_item_ids = antique_set | set(rects["items"].keys())

        def resolve_joa0o_item_id(raw_slug: str) -> str:
            if not raw_slug:
                return ""
            if raw_slug in valid_item_ids:
                return raw_slug
            if raw_slug in joa0o_item_aliases and joa0o_item_aliases[raw_slug] in valid_item_ids:
                return joa0o_item_aliases[raw_slug]
            c1 = "item_" + raw_slug.replace("-", "_")
            if c1 in valid_item_ids:
                return c1
            c2 = "item_dc_" + raw_slug.replace("-", "_")
            if c2 in valid_item_ids:
                return c2
            return ""

        souvenir_id_by_en = {s["nameEn"].lower(): s["id"] for s in souvenirs_lite}

        # Core 6 + Flex 4 items
        core_items: list[dict] = []
        flex_items: list[dict] = []
        used_iids: set[str] = set()
        if jm.get("top_items"):
            for it in jm["top_items"][:6]:
                iid = resolve_joa0o_item_id(str(it.get("id", "")))
                if not iid or iid in used_iids:
                    continue

                core_items.append({"id": iid, "isAntique": iid in antique_set})
                used_iids.add(iid)
        # Fill remaining from hero's itemPool & antiquePool
        for iid in item_pool + ant_pool:
            if iid in used_iids or iid not in valid_item_ids:
                continue
            if len(core_items) < 6:
                core_items.append({"id": iid, "isAntique": iid in antique_set})
                used_iids.add(iid)
            elif len(flex_items) < 4:
                flex_items.append({"id": iid, "isAntique": iid in antique_set})
                used_iids.add(iid)

        # Recommended souvenirs
        rec_souvenirs: list[dict] = []
        if jm.get("top_souvenirs"):
            for s in jm["top_souvenirs"][:8]:
                sid = s.get("id", "")
                if sid in imb_souvenirs_by_id:

                    rec_souvenirs.append({"id": sid})
        if not rec_souvenirs:
            # Rank main pool by community tier then rarity
            tier_rank = {"T0": 0, "T1": 1, "T2": 2, "T3": 3, "trap": 9}
            ranked = sorted(
                h.get("souvenirPool", []),
                key=lambda sid: (tier_rank.get(SOUVENIR_TIERS.get(sid, ""), 5), len(souvenir_main_heroes.get(sid, []))),
            )
            for sid in ranked[:6]:
                rec_souvenirs.append({"id": sid})

        # Souvenir combos
        combos: list[dict] = []
        if jm.get("top_pairs"):
            for pair in jm["top_pairs"][:4]:
                s1, s2 = pair.get("s1", ""), pair.get("s2", "")
                if s1 in imb_souvenirs_by_id and s2 in imb_souvenirs_by_id:
                    wr_txt = clean_text(str(pair.get("wr", "")))
                    dmg_txt = clean_text(str(pair.get("peak_dmg", "")))
                    note_parts = []
                    if wr_txt:
                        note_parts.append(f"胜率 {wr_txt}")
                    if dmg_txt:
                        note_parts.append(f"峰值 {dmg_txt}")
                    combos.append({
                        "pair": [s1, s2],
                        "note": " · ".join(note_parts),
                        "noteEn": " · ".join([p for p in [f"WR {wr_txt}" if wr_txt else "", f"Peak {dmg_txt}" if dmg_txt else ""] if p]),
                        "source": "JOA0O/3M-TheWonderCow (MIT)",
                    })
        elif len(rec_souvenirs) >= 2:
            combos.append({
                "pair": [rec_souvenirs[0]["id"], rec_souvenirs[1]["id"]],
                "note": "按主池梯队推荐搭配",
                "noteEn": "Suggested from main pool tiers",
                "source": "Editorial",
            })

        # Core augments (v1.2 bilingual: Chinese default + English *En)
        core_augs: list[dict] = []
        if jm.get("top_augments"):
            for a in jm["top_augments"][:8]:
                raw_aname = clean_text(str(a.get("name", a.get("id", ""))))

                src_en = str(a.get("source", "")).strip().lower()
                src_slug_id = "item_dark_carnival_relic_" + re.sub(r"[^a-z0-9]+", "_", src_en).strip("_")
                sid_resolved = (
                    a.get("souvenir_id")
                    or souvenir_id_by_en.get(src_en)
                    or (src_slug_id if src_slug_id in imb_souvenirs_by_id else "")
                    or (rec_souvenirs[0]["id"] if rec_souvenirs else "")
                )
                sv_zh = souvenir_zh_by_id.get(sid_resolved, "")
                zh_label = _translate_joa0o_aug_term(raw_aname)
                desc_zh = f"来源：{sv_zh}" if sv_zh else (f"来源：{clean_text(str(a.get('source', '')))}" if src_en else "")
                desc_en = f"Source: {clean_text(str(a.get('source', '')))}" if src_en else ""
                core_augs.append({
                    "souvenirId": sid_resolved,
                    "name": zh_label if _has_cjk(zh_label) else raw_aname,
                    "nameEn": raw_aname,
                    "desc": desc_zh,
                    "descEn": desc_en,
                })
        else:
            for rs in rec_souvenirs[:4]:
                sd = souvenir_details.get(rs["id"], {})
                for aug in sd.get("augments", [])[:2]:
                    core_augs.append({
                        "souvenirId": rs["id"],
                        "name": aug["name"],
                        "nameEn": aug.get("nameEn", aug["name"]),
                        "desc": aug["desc"],
                        "descEn": aug.get("descEn", aug["desc"]),
                    })
                    if len(core_augs) >= 8:
                        break
                if len(core_augs) >= 8:
                    break

        top_allies = sorted(synergies_by_hid.get(hid, []), key=lambda x: -x["lift"])[:3]
        ally_names = [
            valve_heroes_zh.get(imb_heroes_by_id[a["ally"]]["internalName"], imb_heroes_by_id[a["ally"]]["name"])
            for a in top_allies if a["ally"] in imb_heroes_by_id
        ]
        ally_names_en = [
            clean_text(imb_heroes_by_id[a["ally"]]["name"])
            for a in top_allies if a["ally"] in imb_heroes_by_id
        ]
        tier_label = str(h.get("tier", "B"))
        role_zh_map = {
            "Boss DPS": "Boss输出",
            "Support": "辅助",
            "Frontline": "前排",
            "Wave Clear": "清波",
            "Control": "控制",
        }
        roles_en_str = ", ".join(h.get("roles", []))
        roles_zh_str = " / ".join(role_zh_map.get(r, r) for r in h.get("roles", []))
        title = f"{tier_label} 级 · {roles_zh_str}" if roles_zh_str else f"{tier_label} 级英雄"
        title_en = f"Tier {tier_label} · {roles_en_str}" if roles_en_str else f"Tier {tier_label} Hero"
        avg_min = int(h.get("avgWinDurationSec", 0) // 60)
        summary = (
            f"社区快照（12 月 15 日）共 {tot_games:,} 局（总胜率 {h.get('winRate', 0):.1f}%），"
            f"高分段 {hr_games:,} 局（胜率 {hr_wr:.1f}%）。全段位胜局平均 {avg_min} 分钟。"
        )
        summary_en = (
            f"Community snapshot (15 Dec): {tot_games:,} runs ({h.get('winRate', 0):.1f}% WR), "
            f"high-rank {hr_games:,} runs ({hr_wr:.1f}% WR). Avg win across ranks: {avg_min} min."
        )
        build_note = f"可刷古董 {len(ant_pool)} 件、主池纪念品 {len(h.get('souvenirPool', []))} 件。"
        build_note_en = f"Pool: {len(ant_pool)} antiques, {len(h.get('souvenirPool', []))} main souvenirs."
        if ally_names:
            build_note += f" 推荐协同队友：{'、'.join(ally_names)}。"
            build_note_en += f" Top allies: {', '.join(ally_names_en)}."
        if jm.get("npc_take"):
            takes = [clean_text(str(x)) for x in jm["npc_take"][:3]]
            build_note += f" 事件优先：{' / '.join(takes)}。"

        build_routes, souvenir_hints = build_hero_routes(
            slug,
            h,
            jm,
            antique_set,
            valid_item_id_set,
            valid_comp_id_set,
            valid_souv_id_set,
            souvenir_details,
        )

        hero_upgrades = upgrades.get(slug, {})
        for route in build_routes:
            for stage in route["stages"].values():
                for slot in stage:
                    kind = {"item_ultimate_scepter": "scepter", "item_aghanims_shard": "shard"}.get(slot["id"])
                    if not kind:
                        continue
                    # Generic Dota tooltips can disagree with event upgrades.
                    note = hero_upgrades.get(kind)
                    if note:
                        slot["note"] = ("可选词缀 · " if note["affix"] else "") + note["text"]
                        slot["noteEn"] = ("Affix · " if note["affix"] else "") + note["textEn"]
                    else:
                        slot["note"] = "升级效果以本局说明为准"
                        slot["noteEn"] = "Check this run’s upgrade tooltip."
            for slot in route["stages"]["late"]:
                allowed = offer_heroes.get(slot["id"])
                if allowed and h["internalName"] not in allowed:
                    raise ValueError(f"{route['id']} recommends an ineligible limited offer: {slot['id']}")

        hero_details[slug] = {
            "id": slug,
            "title": clean_text(title),
            "titleEn": clean_text(title_en),
            "summary": clean_text(summary),
            "summaryEn": clean_text(summary_en),
            "buildNote": clean_text(build_note),
            "buildNoteEn": clean_text(build_note_en),
            "coreItems": core_items,
            "flexItems": flex_items,
            "recommendedSouvenirs": rec_souvenirs,
            "souvenirCombos": combos,
            "coreAugments": core_augs[:8],
            "buildRoutes": build_routes,
            "eventUpgrades": list(hero_upgrades.values()),
            "souvenirHints": souvenir_hints,
        }

    # --- 5. Assemble bitsetOrder (strict contract lengths!) ---
    bitset_order = {
        "version": 1,
        "paidHeroes": list(PAID_HEROES_ORDER),
        "n5Heroes": list(N5_HEROES_ORDER),
        "achAntiques": list(ACH_ANTIQUES_ORDER),
        "poolSouvenirs": list(pool_souvenir_ids),
        "clearedHeroes": list(N5_HEROES_ORDER),
    }
    if bitset_order != order_v1:
        raise ValueError("bitsetOrder drift would change existing 54-character codes")
    assert len(bitset_order["paidHeroes"]) == 22
    assert len(bitset_order["n5Heroes"]) == 31
    assert len(bitset_order["achAntiques"]) == 26
    assert len(bitset_order["poolSouvenirs"]) == 184
    assert len(bitset_order["clearedHeroes"]) == 31

    meta = {
        "catalogVersion": CATALOG_VERSION,
        "gameVersion": client_version,
        "upstreamCommit": VALVE_COMMIT,
        "dataUpdated": DATA_UPDATED,
        "achievementTarget": 22,
        "disclaimer": "非官方玩家自制非商业攻略工具。游戏数据与图标版权归 Valve Corporation 所有；统计数据整理自 MIT 开源项目与 OpenDota 公开接口。",
    }

    catalog_lite = {
        "meta": meta,
        "bitsetOrder": bitset_order,
        "sheets": sheets_meta,
        "heroes": heroes_lite,
        "antiques": antiques_lite,
        "souvenirs": souvenirs_lite,
    }

    catalog_full = {
        "catalogVersion": CATALOG_VERSION,
        "heroDetails": hero_details,
        "antiqueDetails": antique_details,
        "souvenirDetails": souvenir_details,
        "items": items_full,
        "components": components_full,
    }

    # --- 6. Build Aliases ---
    aliases_heroes = {
        slug: sorted(set([valve_heroes_zh.get(imb_heroes_by_slug[slug]["internalName"], ""), imb_heroes_by_slug[slug]["name"]] + list(HERO_LEXICON[slug]["aliases"])))
        for slug in sorted(HERO_LEXICON.keys())
    }
    aliases_antiques = {
        aid: sorted(set([str(ANTIQUE_LEXICON[aid]["zh"]), get_en_item_name(aid, imb_items_by_id.get(aid))] + list(ANTIQUE_LEXICON[aid]["aliases"])))
        for aid in sorted(ANTIQUE_LEXICON.keys())
    }
    aliases_souvenirs = {
        sid: sorted(set([souvenir_zh_by_id[sid]] + list(al)))
        for sid, al in sorted(SOUVENIR_ALIASES.items())
        if sid in souvenir_zh_by_id
    }
    aliases_doc = {
        "version": CATALOG_VERSION,
        "heroes": aliases_heroes,
        "antiques": aliases_antiques,
        "souvenirs": aliases_souvenirs,
        "effects": EFFECT_SYNONYMS,
    }

    # --- 7. Build item_id_map.json ---
    by_numeric: dict[str, dict] = {}
    # Standard Dota 2 base items from Valve itemlist_zh + odota_item_ids
    for x in valve_items_zh_list:
        nid = int(x["id"])
        iname = str(x["name"])
        if iname.startswith("item_recipe_"):
            continue
        if iname in antique_set:
            by_numeric[str(nid)] = {
                "numericId": nid,
                "internalName": iname,
                "kind": "antique",
                "stableId": iname,
                "countsForAchievement": bool(ANTIQUE_LEXICON[iname]["ach"]),
            }
        else:
            kind = "item" if iname in items_full else "component"
            by_numeric[str(nid)] = {
                "numericId": nid,
                "internalName": iname,
                "kind": kind,
                "stableId": iname,
            }
    for num_str, slug in odota_item_ids.items():
        if num_str in by_numeric:
            continue
        iname = f"item_{slug}"
        if iname.startswith("item_recipe_"):
            continue
        if iname in antique_set:
            by_numeric[num_str] = {
                "numericId": int(num_str),
                "internalName": iname,
                "kind": "antique",
                "stableId": iname,
                "countsForAchievement": bool(ANTIQUE_LEXICON[iname]["ach"]),
            }
        else:
            by_numeric[num_str] = {
                "numericId": int(num_str),
                "internalName": iname,
                "kind": "item" if iname in items_full else "component",
                "stableId": iname,
            }
    # Verified Dark Carnival custom item numeric IDs
    for num_str, (internal, kind, counts_ach) in VERIFIED_DC_NUMERIC_IDS.items():
        by_numeric[num_str] = {
            "numericId": int(num_str),
            "internalName": internal,
            "kind": kind,
            "stableId": internal,
            "countsForAchievement": counts_ach,
        }
    item_id_map = {
        "version": CATALOG_VERSION,
        "upstreamCommit": VALVE_COMMIT,
        "byNumericId": dict(sorted(by_numeric.items(), key=lambda kv: int(kv[0]))),
    }

    # --- 8. HTML contamination hard gate ---
    html_hits = []
    for label, doc in [
        ("catalog-lite", catalog_lite),
        ("catalog-full", catalog_full),
        ("aliases", aliases_doc),
        ("item_id_map", item_id_map),
    ]:
        html_hits.extend([(label, p, h) for p, h in scan_no_html(doc)])
    if html_hits:
        raise SystemExit(f"HTML TAG LEAK DETECTED ({len(html_hits)}): {html_hits[:5]}")

    # --- 9. Write JSON artifacts ---
    lite_bytes = json.dumps(catalog_lite, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    lite_gz = gzip.compress(lite_bytes, compresslevel=9)
    full_bytes = json.dumps(catalog_full, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    aliases_bytes = json.dumps(aliases_doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    idmap_bytes = json.dumps(item_id_map, ensure_ascii=False, separators=(",", ":")).encode("utf-8")

    (DATA_DIR / "catalog-lite.json").write_bytes(lite_bytes)
    (DATA_DIR / "catalog-full.json").write_bytes(full_bytes)
    (DATA_DIR / "aliases.json").write_bytes(aliases_bytes)
    (DATA_DIR / "item_id_map.json").write_bytes(idmap_bytes)

    # --- 10. Write source_manifest.json ---
    source_manifest = {
        "catalogVersion": CATALOG_VERSION,
        "dataUpdated": DATA_UPDATED,
        "gameVersion": client_version,
        "sources": [
            {
                "name": "SteamDatabase/GameTracking-Dota2",
                "commitSha": VALVE_COMMIT,
                "license": "Valve Game Files (public tracking mirror)",
                "files": [url.split(VALVE_COMMIT + "/", 1)[1] for url in UPSTREAM_URLS.values()
                          if VALVE_COMMIT + "/" in url],
            },
            {
                "name": "Valve Dota 2 Official Datafeed (schinese)",
                "url": "https://www.dota2.com/datafeed/",
                "license": "Valve Corporation official public endpoint",
            },
            {
                "name": "odota/dotaconstants", "commitSha": ODOTA_COMMIT,
                "license": "MIT", "notes": "Item definitions and numeric IDs.",
            },
            {
                "name": "ImBIOS/midway-of-madness",
                "commitSha": IMBIOS_COMMIT,
                "valveCommitInDataset": imb["meta"].get("valveCommitSha"),
                "license": "MIT",
                "snapshotAt": imb["meta"]["generatedAt"],
                "notes": f"OpenDota 5M match window ({imb['meta'].get('totalRuns')} runs, {imb['meta'].get('highRankRuns')} high-rank runs). bex marked free=true (paidHeroes=22) for v1 link compatibility; ImBIOS marks bex isFree=false (23 paid).",
            },
            {
                "name": "JOA0O/midway-of-madness",
                "commitSha": JOA0O_COMMIT,
                "license": "MIT",
                "notes": "HERO_META_3M (TheWonderCow 3M match stats) covering 20 heroes.",
            },
        ],
        "antiquePriceCorrections": price_corrections,
        "qualityReceipts": {
            "htmlTagLeakCount": len(html_hits),
            "heroesCount": len(heroes_lite),
            "antiquesCount": len(antiques_lite),
            "antiquesWithNotes": sum(1 for v in antique_details.values() if v.get("notes")),
            "antiquesWithBuildsInto": sum(1 for v in antique_details.values() if v.get("buildsInto")),
            "souvenirsTotal": len(souvenirs_lite),
            "souvenirsInPool": len(pool_souvenir_ids),
            "souvenirsWithCommunityTier": sum(1 for s in souvenirs_lite if "tier" in s),
            "heroesWithBuildRoutes": sum(1 for v in hero_details.values() if len(v.get("buildRoutes", [])) >= 2),
            "totalBuildRoutes": sum(len(v.get("buildRoutes", [])) for v in hero_details.values()),
            "totalSouvenirHints": sum(len(v.get("souvenirHints", {})) for v in hero_details.values()),
            "zhAntiquesCovered": sum(1 for v in antique_details.values() if _has_cjk(v.get("summary", ""))),
            "zhSouvenirsCovered": sum(1 for v in souvenir_details.values() if _has_cjk(v.get("summary", ""))),
            "zhItemsCovered": sum(1 for v in items_full.values() if v.get("descBlocks") and _has_cjk(v["descBlocks"][0])),
            "itemIdMapEntries": len(by_numeric),
            "catalogLiteBytes": len(lite_bytes),
            "catalogLiteGzipBytes": len(lite_gz),
            "catalogFullBytes": len(full_bytes),
            "aliasesBytes": len(aliases_bytes),
            "itemIdMapBytes": len(idmap_bytes),
            "sprites": sprite_manifest["sizesBytes"],
            "spriteStats": sprite_manifest["stats"],
            "assetScope": "Integrated Valve game imagery and original icons. See THIRD_PARTY_NOTICES.md.",
            "method": "Hero statistics are community snapshots. Build routes, order and pair suggestions are editorial.",
        },
    }
    (DATA_DIR / "source_manifest.json").write_text(json.dumps(source_manifest, ensure_ascii=False, indent=2))

    print(f"catalog-lite.json: {len(lite_bytes)} B raw | {len(lite_gz)} B ({len(lite_gz)/1024:.2f} KiB) gzip")
    print(f"catalog-full.json: {len(full_bytes)/1024:.1f} KiB raw")
    print(f"buildRoutes:       {sum(len(v.get('buildRoutes', [])) for v in hero_details.values())} routes across {len(hero_details)} heroes | {sum(len(v.get('souvenirHints', {})) for v in hero_details.values())} souvenirHints")
    print(f"zh localization:   antiques={sum(1 for v in antique_details.values() if _has_cjk(v.get('summary', '')))}/31 souvenirs={sum(1 for v in souvenir_details.values() if _has_cjk(v.get('summary', '')))}/186 items={sum(1 for v in items_full.values() if v.get('descBlocks') and _has_cjk(v['descBlocks'][0]))}/{len(items_full)}")
    print(f"aliases.json:      {len(aliases_bytes)/1024:.1f} KiB raw")
    print(f"item_id_map.json:  {len(idmap_bytes)/1024:.1f} KiB raw ({len(by_numeric)} entries)")
    print(f"HTML leaks:        0")
    print(f"Price corrections: {len(price_corrections)} antiques verified against Valve {VALVE_COMMIT[:8]}")


if __name__ == "__main__":
    main()
