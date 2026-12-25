#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Curated multi-route Build & souvenir-hint generator for all 31 Midway Vault heroes.

Design constraints (contract v1.2):
  - Every hero gets 2-4 distinct, high-signal BuildRoutes with bilingual (zh/en) fields.
  - Every route's stages.antiques contains 2-4 antiques STRICTLY inside that hero's antiquePool.
  - Every BuildSlot.id, keySouvenirs, priorityAntiques, priorityItems, bestCombos pair ID
    must exist in catalog (antiques / items / components / souvenirs) — zero dangling refs.
  - Build order is editorial. JOA0O pair notes are included where available.
"""

from __future__ import annotations

import re
from typing import Any


def _s(
    item_id: str,
    note: str,
    note_en: str,
    kind: str = "item",
) -> dict[str, Any]:
    d: dict[str, Any] = {"id": item_id, "kind": kind, "note": note, "noteEn": note_en}
    return d


def _a(aid: str, note: str, note_en: str) -> dict[str, Any]:
    return _s(aid, note, note_en, kind="antique")


def _sv(short_or_id: str) -> str:
    if short_or_id.startswith("item_dark_carnival_relic_"):
        return short_or_id
    return f"item_dark_carnival_relic_{short_or_id}"


def _route(
    slug: str,
    name: str,
    name_en: str,
    tagline: str,
    tagline_en: str,
    tags: list[str],
    tags_en: list[str],
    diff: str,
    diff_en: str,
    key_sv: list[str],
    early: list[dict[str, Any]],
    antiques: list[dict[str, Any]],
    late: list[dict[str, Any]],
    combos: list[tuple[str, str, str, str]],
) -> dict[str, Any]:
    return {
        "slug": slug,
        "name": name,
        "nameEn": name_en,
        "tagline": tagline,
        "taglineEn": tagline_en,
        "playstyleTags": tags,
        "playstyleTagsEn": tags_en,
        "difficultyTag": diff,
        "difficultyTagEn": diff_en,
        "keySouvenirs": [_sv(x) for x in key_sv],
        "early": early,
        "antiques": antiques,
        "late": late,
        "combos": [(_sv(a), _sv(b), n, ne) for a, b, n, ne in combos],
    }


def _hint(
    sv_short: str,
    route_slug: str,
    summary: str,
    summary_en: str,
    priority_antiques: list[str],
    priority_items: list[str],
) -> dict[str, Any]:
    return {
        "souvenirId": _sv(sv_short),
        "routeSlug": route_slug,
        "summary": summary,
        "summaryEn": summary_en,
        "priorityAntiques": priority_antiques,
        "priorityItems": priority_items,
    }


# ---------------------------------------------------------------------------
# All 31 Heroes: 2-4 distinct, pool-verified Build Routes + Souvenir Hints
# ---------------------------------------------------------------------------
HERO_ROUTE_SPECS: dict[str, dict[str, Any]] = {
    "arc_warden": {
        "routes": [
            _route(
                "turret_lightning",
                "雷暴分身炮台流",
                "Tempest Turret Lightning",
                "双体双倍部署信标炮台与连锁闪电，清波与打 Boss 双顶级。",
                "Double-cast deployable turrets and chain lightning for top wave clear and boss DPS.",
                ["召唤清场", "雷电爆发", "双倍触发"],
                ["Summon Clear", "Chain Lightning", "Double Cast"],
                "难5+ 主推", "N5+ pick",
                ["deploy_turrets", "side_gunner", "overload", "gatling_core"],
                [
                    _s("item_maelstrom", "清波核心过渡", "Core wave-clear opener"),
                    _s("item_power_treads", "攻速移速平滑", "Balanced attack speed"),
                    _s("item_dragon_lance", "安全输出射程", "Safe positioning range"),
                ],
                [
                    _a("item_dc_spell_prism", "首合减CD双放炮台", "CDR for double turrets"),
                    _a("item_dc_ballista", "射程质变+击退", "Range spike + knockback"),
                    _a("item_dc_apex", "后期全属性暴涨", "Late all-stat surge"),
                ],
                [
                    _s("item_mjollnir", "双体闪电链主C", "Dual-body chain DPS"),
                    _s("item_hurricane_pike", "拉开身位防突脸", "Anti-dive mobility"),
                    _s("item_greater_crit", "炮击暴击质变", "Crit spike on clones"),
                    _s("item_satanic", "高难站桩吸血", "Late-game sustain"),
                    _s("item_black_king_bar", "Boss战防打断", "Boss fight immunity"),
                    _s("item_starforge", "大后期终极神器", "Ultra-late finisher"),
                ],
                [
                    ("deploy_turrets", "side_gunner", "信标与侧翼机枪双倍铺场", "Double-cast beacons and side gunner coverage"),
                    ("gatling_core", "overload", "高频触发闪电将军连锁", "Rapid procs for Overload lightning"),
                ],
            ),
            _route(
                "crit_khanda_burst",
                "绝刃物理爆杀流",
                "Khanda Crit Sniper",
                "依托高攻击力与双体绝刃/暴击，瞬间融化高难精英与 Boss。",
                "Abuse dual-body Khanda procs and heavy crits to melt high-diff bosses.",
                ["单体秒Boss", "暴击物理", "远程炮台"],
                ["Boss Burst", "Phys Crit", "Ranged Carry"],
                "高难推荐", "High Diff",
                ["kazurai_katana", "mark", "fatal_bonds", "eldwurms_heart"],
                [
                    _s("item_lesser_crit", "爆伤前置件", "Early crit foundation"),
                    _s("item_phylactery", "绝刃合成前置", "Builds into Khanda"),
                    _s("item_yasha", "攻速与移速", "Tempo DPS & speed"),
                ],
                [
                    _a("item_dc_khanda", "双体点名爆发", "Dual-cast targeted burst"),
                    _a("item_dc_trident", "全能三修面板", "Tri-stat carry spike"),
                    _a("item_dc_paladin_sword", "吸血续航保底", "Lifesteal sustain"),
                ],
                [
                    _s("item_greater_crit", "双体核心暴击", "Core dual-body crit"),
                    _s("item_hydras_breath", "毒伤破防扩AOE", "Poison cleave & shred"),
                    _s("item_butterfly", "攻速闪避双修", "IAS + evasion defense"),
                    _s("item_skadi", "减速限疗打Boss", "Boss slow & anti-heal"),
                    _s("item_manta", "四体分身叠加", "Quad-clone burst"),
                    _s("item_swift_blink", "爆发切入调整", "Repositioning blink"),
                ],
                [
                    ("kazurai_katana", "fatal_bonds", "连环伤害放大单体爆杀", "Amplified single-target bleed burst"),
                    ("eldwurms_heart", "mark", "龙心叠加弱点标记", "Stacking vulnerability on boss"),
                ],
            ),
            _route(
                "clone_control_support",
                "羊刀控场辅助流",
                "Hex Control Support",
                "双倍原力鞋/亲王短刀/守卫之眼打满软硬控，护航队友稳通。",
                "Double-cast control antiques and utility to lock down waves for the squad.",
                ["团队控制", "功能辅助", "稳健通关"],
                ["Team Control", "Utility", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["double_bubble", "flux_repulsor", "frostbite_skull", "old_pebble"],
                [
                    _s("item_arcane_boots", "团队回蓝起步", "Squad mana engine"),
                    _s("item_rod_of_atos", "缚灵索前置控制", "Early root setup"),
                    _s("item_force_staff", "救人风筝工具", "Save & kite tool"),
                ],
                [
                    _a("item_dc_princes_knife", "高频变羊控怪", "Frequent hex proc"),
                    _a("item_watchers_gaze", "双倍群体石化", "Double AoE petrify"),
                    _a("item_dc_force_boots", "解控与双推风筝", "Double force + dispel"),
                    _a("item_necronomicon_4", "双倍召唤反隐", "Dual summon wave push"),
                ],
                [
                    _s("item_gungir", "群控配合泡罩", "AoE root + bubble"),
                    _s("item_wind_waker", "保命与控场", "Save & interrupt"),
                    _s("item_ultimate_scepter", "双体技能质变", "Aghs double utility"),
                    _s("item_caduceus", "团队光环增益", "Team aura amplify"),
                    _s("item_black_king_bar", "确保双放完成", "Guaranteed casts"),
                ],
                [
                    ("double_bubble", "flux_repulsor", "双气泡配电容控场拉满", "Layered bubble shields & knockback"),
                    ("frostbite_skull", "old_pebble", "冰冻配石头稳定控波", "Freeze + stun control chain"),
                ],
            ),
        ],
        "hints": [
            _hint("deploy_turrets", "turret_lightning", "开局必走雷暴炮台流，优先合出法术棱镜缩短双放 CD。", "Lock Turret Lightning; rush Spell Prism to double-cast beacons.", ["item_dc_spell_prism", "item_dc_ballista"], ["item_mjollnir", "item_starforge"]),
            _hint("side_gunner", "turret_lightning", "侧翼机枪完美吃攻速与闪电链，优先雷锤与弩炮。", "Side Gunner scales with IAS and chain lightning; grab Mjollnir & Ballista.", ["item_dc_ballista", "item_dc_apex"], ["item_mjollnir", "item_greater_crit"]),
            _hint("overload", "turret_lightning", "高频法术触发闪电将军，配加特林核心直接清屏。", "Pair Overload with Gatling Core and Spell Prism for screen-wide arcs.", ["item_dc_spell_prism", "item_dc_apex"], ["item_mjollnir", "item_hurricane_pike"]),
            _hint("kazurai_katana", "crit_khanda_burst", "陆行太刀转绝刃暴击流，打 Boss 峰值最高。", "Pivot to Crit Sniper; stack Trident and Daedalus for boss melts.", ["item_dc_khanda", "item_dc_trident"], ["item_greater_crit", "item_hydras_breath"]),
            _hint("double_bubble", "clone_control_support", "双倍泡泡可走团队控场保护流，稳过难 5。", "Use Double Bubble to anchor the control-support route.", ["item_watchers_gaze", "item_dc_princes_knife"], ["item_gungir", "item_wind_waker"]),
        ],
    },
    "axe": {
        "routes": [
            _route(
                "helix_thorn_tank",
                "狂暴反伤肉盾流",
                "Helix Thorns Tank",
                "靠背甲/鱼竿/旋翼贴脸吃伤触发高频反螺旋，前排又肉又爆。",
                "Frontline soak with Bristleback, Kraken Shell, and Rotor for relentless spin procs.",
                ["前排坦克", "反伤清波", "高容错"],
                ["Frontline", "Thorns Spin", "Forgiving"],
                "难5+ 主推", "N5+ pick",
                ["bristleback", "raging_rotor", "kraken_shell", "veil_of_avernus"],
                [
                    _s("item_vanguard", "前期格挡抗压", "Early damage block"),
                    _s("item_phase_boots", "穿怪吼住前排", "Phase into call range"),
                    _s("item_armlet", "低血高甲爆转", "High-armor spin spike"),
                ],
                [
                    _a("item_dc_paladin_sword", "回血续航核心", "Core heal & lifesteal"),
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Squad magic barrier"),
                    _a("item_dc_giants_ring", "力量光环烫伤", "STR burn aura"),
                ],
                [
                    _s("item_shivas_guard", "减攻速配反伤", "Armor + AoE slow"),
                    _s("item_assault", "护甲光环核心", "Squad armor aura"),
                    _s("item_overwhelming_blink", "跳吼爆发控制", "Initiation slam"),
                    _s("item_black_king_bar", "防控制断转", "Uninterruptible tank"),
                    _s("item_satanic", "关键残血回满", "Clutch full heal"),
                    _s("item_ristuls_devotion", "高难光环坦度", "Late raid durability"),
                ],
                [
                    ("kraken_shell", "veil_of_avernus", "坦度与面纱双重减伤回血", "Layered block and shield sustain"),
                    ("bristleback", "kraken_shell", "双反伤神级前排组合", "Classic dual-reflect frontline"),
                ],
            ),
            _route(
                "havoc_call_bruiser",
                "浩劫跳吼半肉流",
                "Havoc Slam Bruiser",
                "力量堆叠配浩劫巨锤、恶牛角与盛势闪光，跳吼一套打残精英群。",
                "Stack Strength with Havoc Hammer and Overwhelming Blink for explosive call bursts.",
                ["开团爆发", "力量战士", "硬控先手"],
                ["Engage Burst", "STR Bruiser", "Hard CC"],
                "高难推荐", "High Diff",
                ["shadow_wave", "trample_hooves", "dark_rift_scythe", "red_mist_war_drum"],
                [
                    _s("item_blink", "跳吼先手核心", "Core initiation blink"),
                    _s("item_sange", "状态抗性过渡", "Early status resist"),
                    _s("item_power_treads", "力量切换撑血", "STR treads durability"),
                ],
                [
                    _a("item_dc_havoc_hammer", "力量爆发击退", "STR knockback nuke"),
                    _a("item_dc_minotaur_horn", "免费魔免冲阵", "Free debuff immunity"),
                    _a("item_dc_apex", "终极力量翻倍", "Massive late STR"),
                    _a("item_dc_spell_prism", "高频狂战士之吼", "Lower Call cooldown"),
                ],
                [
                    _s("item_overwhelming_blink", "力量跳刀轰炸", "STR blink slam"),
                    _s("item_sange_and_yasha", "移速状态抗性", "Status resist + pace"),
                    _s("item_harpoon", "拉怪补足输出", "Gap close + slow"),
                    _s("item_ultimate_scepter", "减伤叠甲神杖", "Aghs Call durability"),
                    _s("item_assault", "降甲放大物理", "Armor shred aura"),
                ],
                [
                    ("juxtapose", "raging_rotor", "幻象联动狂暴旋翼狂轰", "Illusion procs amplify Rotor DPS"),
                    ("shadow_wave", "trample_hooves", "暗影波配踩踏高伤清波", "Wave heal + stomp AoE burst"),
                ],
            ),
            _route(
                "cleave_whetstone_dps",
                "五锋斩杀物理流",
                "Penta Cleave Execute",
                "围绕狂暴战旗与刽子手磨刀石补足物理斩杀，低血小怪直接连环斩。",
                "Build cleave and attack speed to chain Culling Blade executions across waves.",
                ["斩杀收割", "物理输出", "快速清波"],
                ["Execute Chain", "Phys DPS", "Fast Clear"],
                "稳健通关", "Safe Clear",
                ["executioners_whetstone", "bloody_stew", "berserkers_blood", "old_pebble"],
                [
                    _s("item_armlet", "攻速与高攻", "Early damage & IAS"),
                    _s("item_yasha", "移速顺滑切入", "Move speed tempo"),
                    _s("item_lifesteal", "基础站撸吸血", "Early lifesteal"),
                ],
                [
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee range & maim"),
                    _a("item_treads_of_ermacor", "三修高面板", "High stat spike"),
                    _a("item_dc_elven_tunic", "攻速闪避兼备", "IAS + evasion"),
                ],
                [
                    _s("item_berserkers_sabatons", "高攻速配战鼓", "Frenzy boot synergy"),
                    _s("item_assault", "团战减甲攻速", "Armor shred + IAS"),
                    _s("item_sange_and_yasha", "移速肉度平衡", "Balanced chase"),
                    _s("item_satanic", "爆发吸血反打", "Full lifesteal reset"),
                    _s("item_wind_waker", "脱战保命吹风", "Emergency reset"),
                ],
                [
                    ("executioners_whetstone", "bloody_stew", "斩杀强化配血腥浓汤续航", "Execute buffs with stew sustain"),
                    ("red_mist_war_drum", "dark_rift_scythe", "战旗加速收割镰刀", "War drum speed into scythe"),
                ],
            ),
        ],
        "hints": [
            _hint("shadow_wave", "havoc_call_bruiser", "斧王胜率第一纪念品，走跳吼半肉打满高频暗影波。", "Highest-WR Axe relic; run bruiser call to maximize wave hits.", ["item_dc_paladin_sword", "item_dc_havoc_hammer"], ["item_overwhelming_blink", "item_assault"]),
            _hint("raging_rotor", "helix_thorn_tank", "狂暴旋翼必冲坦度与魔免，贴脸站撸收益爆炸。", "Stack armor and duration around Raging Rotor for nonstop spins.", ["item_dc_paladin_sword", "item_dc_giants_ring"], ["item_shivas_guard", "item_assault"]),
            _hint("veil_of_avernus", "helix_thorn_tank", "魔霭面纱搭鱼竿组成 77% 胜率前排铁三角。", "Pair with Kraken Shell for the top-WR frontline shield core.", ["item_dc_arcanists_armor", "item_dc_paladin_sword"], ["item_shivas_guard", "item_ristuls_devotion"]),
            _hint("bristleback", "helix_thorn_tank", "T0 刺背背甲让你彻底化身反伤堡垒。", "T0 Bristleback turns Axe into an unkillable thorns engine.", ["item_dc_giants_ring", "item_dc_arcanists_armor"], ["item_assault", "item_satanic"]),
            _hint("executioners_whetstone", "cleave_whetstone_dps", "磨刀石强化斩杀，可偏物理五锋剑加速清波。", "Lean into cleave & attack speed to chain executions.", ["item_dc_penta_edged_sword", "item_dc_elven_tunic"], ["item_berserkers_sabatons", "item_sange_and_yasha"]),
        ],
    },
    "bex": {
        "routes": [
            _route(
                "turret_ward_zoo",
                "信标巫毒召唤流",
                "Beacon Ward Swarm",
                "利用基恩信标、巫毒法杖与胆囊肿胀铺满召唤物和范围毒池。",
                "Flood arenas with deployable turrets, Death Wards, and bloated bile zones.",
                ["召唤铺场", "AOE清波", "安全输出"],
                ["Summon Swarm", "AoE Clear", "Safe DPS"],
                "难5+ 主推", "N5+ pick",
                ["deploy_turrets", "death_ward", "bloated_bilesac", "proximity_mine"],
                [
                    _s("item_arcane_boots", "前期蓝量支撑", "Early mana sustain"),
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_aether_lens", "安全铺设距离", "Safe deploy range"),
                ],
                [
                    _a("item_necronomicon_4", "召唤大军成型", "Extra summon DPS"),
                    _a("item_dc_spell_prism", "减CD铺更多炮台", "CDR for turret spam"),
                    _a("item_dc_arcanists_armor", "保召唤物+魔抗", "Armor aura for squad"),
                ],
                [
                    _s("item_guardian_greaves", "团队奶鞋+驱散", "Squad heal & dispel"),
                    _s("item_octarine_core", "极致冷却缩减", "Max CDR uptime"),
                    _s("item_shivas_guard", "减疗减速聚怪", "AoE slow & anti-heal"),
                    _s("item_assault", "强化召唤攻速", "Aura boosts summons"),
                    _s("item_ultimate_scepter", "神杖质变技能", "Core Aghs upgrade"),
                    _s("item_starforge", "后期全能升阶", "Late power spike"),
                ],
                [
                    ("deploy_turrets", "death_ward", "信标炮台与巫毒棒双核清场", "Turrets and Death Ward melt waves"),
                    ("bloated_bilesac", "proximity_mine", "胆囊范围减速接爆炸靴", "Bile zone traps enemies on mines"),
                ],
            ),
            _route(
                "spell_tank_aura",
                "血精法坦光环流",
                "Bloodstone Aura Tank",
                "堆高法术吸血、魔抗与护甲光环，站场吸收伤害同时持续磨死怪潮。",
                "Frontline spell-lifesteal tank stacking aura durability and sustained AoE.",
                ["法系坦克", "团队光环", "高容错"],
                ["Spell Tank", "Team Aura", "High Sustain"],
                "稳健通关", "Safe Clear",
                ["shadow_wave", "veil_of_avernus", "engorgers_orb", "fertile_wraps"],
                [
                    _s("item_voodoo_mask", "法术吸血起步", "Early spell lifesteal"),
                    _s("item_soul_booster", "血精石前置撑血", "HP/MP pool base"),
                    _s("item_pipe", "魔抗护盾保护", "Optional magic barrier"),
                ],
                [
                    _a("item_wand_of_the_brine", "气泡驱散救人", "Bubble save & heal"),
                    _a("item_dc_paladin_sword", "全治疗增幅", "Boosts all healing"),
                    _a("item_dc_vermillion_robe", "低血爆发反打", "Low-HP spell surge"),
                ],
                [
                    _s("item_bloodstone", "法术吸血核心", "Core spell lifesteal"),
                    _s("item_shivas_guard", "高护甲+范围法伤", "Armor + AoE pulse"),
                    _s("item_ristuls_devotion", "顶级团队光环", "Best team aura"),
                    _s("item_dc_boots_of_bearing", "攻移速双光环", "Drums mobility aura"),
                    _s("item_wind_waker", "危急吹风拉扯", "Clutch save tool"),
                ],
                [
                    ("shadow_wave", "veil_of_avernus", "祭披回血配面纱减伤", "Shadow wave heal + Veil buffer"),
                    ("engorgers_orb", "fertile_wraps", "专属双件拉满成长肉度", "Signature growth & sustain pair"),
                ],
            ),
            _route(
                "arcane_frost_nuke",
                "极寒天裔法爆流",
                "Arcane Frost Nuker",
                "利用减 CD 与永恒遗物放大天裔之杖和霜燃颅骨的持续法术轰炸。",
                "Maximize debuff amp and CDR around Arcane Bolt and Frostbite Skull.",
                ["法系爆发", "减益控制", "远距拉扯"],
                ["Spell Burst", "Debuff CC", "Kiting"],
                "高难推荐", "High Diff",
                ["arcane_bolt", "frostbite_skull", "curse_whistle", "stormcrafters_armor"],
                [
                    _s("item_aether_lens", "拉长施法距离", "Cast range safety"),
                    _s("item_veil_of_discord", "魔法易伤过渡", "Spell amp opener"),
                    _s("item_void_stone", "回蓝支撑连招", "Mana regen base"),
                ],
                [
                    _a("item_dc_timeless_relic", "法强+减益延长", "Spell amp + debuff amp"),
                    _a("item_dc_spell_prism", "无缝技能循环", "Spam cycle CDR"),
                    _a("item_dc_devils_will", "高阶法系上限", "Late caster ceiling"),
                ],
                [
                    _s("item_crellas_crozier", "法系输出质变", "Core caster amplifier"),
                    _s("item_octarine_core", "极致技能频率", "Max spell uptime"),
                    _s("item_arcane_blink", "施法速度减CD", "Fast blink combo"),
                    _s("item_black_king_bar", "安全倾泻爆发", "Safe nuke window"),
                    _s("item_aghanims_shard", "性价比补强", "Value shard spike"),
                ],
                [
                    ("arcane_bolt", "frostbite_skull", "冰冻定身确保天裔全中", "Root guarantees bolt hits"),
                    ("curse_whistle", "stormcrafters_armor", "口哨易伤联动风暴护甲", "Curse amp with Stormcrafter"),
                ],
            ),
        ],
        "hints": [
            _hint("deploy_turrets", "turret_ward_zoo", "拿到基恩信标优先走召唤炮台流，直奔冥灵书和法术棱镜。", "Rush Necronomicon & Spell Prism to scale Beacon turrets.", ["item_necronomicon_4", "item_dc_spell_prism"], ["item_octarine_core", "item_assault"]),
            _hint("death_ward", "turret_ward_zoo", "巫毒法杖配合强袭与玲珑心，清怪效率直接翻倍。", "Pair Death Ward with Assault & Octarine for huge wave DPS.", ["item_dc_spell_prism", "item_necronomicon_4"], ["item_guardian_greaves", "item_assault"]),
            _hint("shadow_wave", "spell_tank_aura", "暗影波适合转型血精光环坦，队伍续航拉满。", "Pivot to Bloodstone aura tank to keep the whole team up.", ["item_wand_of_the_brine", "item_dc_paladin_sword"], ["item_bloodstone", "item_ristuls_devotion"]),
            _hint("arcane_bolt", "arcane_frost_nuke", "天裔之杖主打减益与法强，补永恒遗物收益最高。", "Build Timeless Relic and Crella's Crozier for bolt spam.", ["item_dc_timeless_relic", "item_dc_spell_prism"], ["item_crellas_crozier", "item_octarine_core"]),
        ],
    },
    "crystal_maiden": {
        "routes": [
            _route(
                "frost_turret_nova",
                "极寒炮台冰霜流",
                "Arctic Turret Nova",
                "北极外套配基恩信标、天裔之杖，利用高控场稳稳清场打满 1.4M 峰值。",
                "Pair Arctic Coat with turrets and Arcane Bolt for safe freezing control and top DPS.",
                ["冰霜控场", "召唤清波", "高难主推"],
                ["Frost CC", "Turret Clear", "Meta Pick"],
                "难5+ 主推", "N5+ pick",
                ["strygwyrs_tooth", "arctic_coat", "chilling_cane", "arcane_bolt"],
                [
                    _s("item_arcane_boots", "全队回蓝起步", "Early mana engine"),
                    _s("item_kaya", "法强与回蓝", "Spell amp & mana"),
                    _s("item_glimmer_cape", "开大保命隐身", "Safe channel cloak"),
                ],
                [
                    _a("item_dc_spell_prism", "减CD无限冰封", "CDR for Frostbite loop"),
                    _a("item_dc_timeless_relic", "冰冻时长+法强", "Longer roots + amp"),
                    _a("item_wand_of_the_brine", "气泡驱散救主", "Bubble save & heal"),
                ],
                [
                    _s("item_octarine_core", "冰封无缝衔接", "Permaroot uptime"),
                    _s("item_crellas_crozier", "高难法爆放大", "Major spell amp"),
                    _s("item_shivas_guard", "冰女护甲减速", "Armor + chill aura"),
                    _s("item_black_king_bar", "开大防打断", "Guaranteed ultimate"),
                    _s("item_ultimate_scepter", "冰封大招质变", "Core Aghs ult"),
                    _s("item_wind_waker", "保命风筝拉扯", "Clutch reposition"),
                ],
                [
                    ("arctic_coat", "chilling_cane", "冰衣配寒杖法力伤害双叠", "Arctic Coat stacks Chilling Cane DPS"),
                    ("arcane_bolt", "arctic_coat", "冰霜易伤放大天裔连发", "Chilled targets amplify Arcane Bolt"),
                ],
            ),
            _route(
                "root_support_aura",
                "蛇妖永控辅助流",
                "Gorgon Control Support",
                "以史德利古尔之牙与蛇发女妖宝石为核心，打满冻结/石化与团队光环。",
                "Anchor runs with Strygwyr's Tooth, Gorgon's Gem, and team utility auras.",
                ["永控辅助", "团队光环", "低成本稳通"],
                ["Permaroot", "Team Aura", "Budget Clear"],
                "稳健通关", "Safe Clear",
                ["tether", "gorgons_gem", "frosty_locket", "miniature_igloo"],
                [
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_force_staff", "保命位移工具", "Squad save tool"),
                    _s("item_rod_of_atos", "缚灵索控场", "Early root tool"),
                ],
                [
                    _a("item_dc_telescope", "施法距离光环", "Squad cast range aura"),
                    _a("item_dc_arcanists_armor", "团队魔抗盾甲", "Magic shield aura"),
                    _a("item_dc_trickster_cloak", "低血隐身保命", "Clutch stealth save"),
                ],
                [
                    _s("item_guardian_greaves", "团队抬血驱散", "AOE heal + dispel"),
                    _s("item_dc_boots_of_bearing", "全队跑速攻速", "Mobility aura boots"),
                    _s("item_gungir", "大范围缠绕", "AoE root follow-up"),
                    _s("item_kaya_and_sange", "减益抗性肉度", "Tankier casting"),
                    _s("item_aghanims_shard", "冰晶分身控怪", "High-value shard"),
                ],
                [
                    ("gorgons_gem", "frosty_locket", "宝石配冰坠双倍控制链", "Layered petrify & freeze chain"),
                    ("tether", "miniature_igloo", "连线护盾配冰屋团队回血", "Tether healing boosted by Igloo"),
                ],
            ),
            _route(
                "bloodstone_ult_bomb",
                "血精极寒核爆流",
                "Bloodstone Field Bomb",
                "秘奥闪光切入人群开极寒领域，靠血精石与朱红级法强硬顶怪潮。",
                "Blink into waves with Freezing Field sustained by Bloodstone spell lifesteal.",
                ["大招核爆", "法术吸血", "清屏爽玩"],
                ["Ult Bomb", "Spell Lifesteal", "Wave Wipe"],
                "趣味高伤", "High Burst",
                ["death_ward", "frostbite_skull", "curiosity", "clasureme_cloak"],
                [
                    _s("item_voodoo_mask", "法术吸血前置", "Early spell lifesteal"),
                    _s("item_blink", "跳大先手核心", "Core blink ult"),
                    _s("item_point_booster", "血精/神杖前置", "HP & mana pool"),
                ],
                [
                    _a("item_dc_devils_will", "极限法强上限", "Max spell damage"),
                    _a("item_dc_paladin_sword", "放大法术吸血", "Boosts lifesteal heal"),
                    _a("item_dc_force_boots", "解控调整站位", "Dispel reposition"),
                ],
                [
                    _s("item_bloodstone", "大招吸满血量", "Core ult sustain"),
                    _s("item_arcane_blink", "快放缩CD跳大", "Fast blink-ult cycle"),
                    _s("item_kaya_and_sange", "法强与生存兼顾", "Spell amp + HP"),
                    _s("item_shivas_guard", "跳进减速保命", "Armor + AoE blast"),
                    _s("item_starforge", "大后期爆发", "Ultra-late scaling"),
                ],
                [
                    ("arcane_bolt", "chilling_cane", "寒杖高蓝量加成法爆", "Mana-scaling nuke combo"),
                    ("frostbite_skull", "death_ward", "冰封定身吃满巫毒棒", "Frozen foes eat full ward"),
                ],
            ),
        ],
        "hints": [
            _hint("strygwyrs_tooth", "frost_turret_nova", "冰女 74% 胜率第一神物！主追冰封与法术棱镜。", "74% WR #1 relic on CM! Maximize Frostbite & Spell Prism.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_octarine_core", "item_crellas_crozier"]),
            _hint("tether", "root_support_aura", "Tether 配合冰川护卫直接化身最强团队保姆。", "Tether turns CM into a top-tier squad battery & shielder.", ["item_dc_telescope", "item_wand_of_the_brine"], ["item_guardian_greaves", "item_dc_boots_of_bearing"]),
            _hint("arcane_bolt", "frost_turret_nova", "天裔之杖走极寒法爆流，后期配克莱拉牧杖伤害爆表。", "Stack Arcane Bolt with Crella's Crozier and Timeless Relic.", ["item_dc_timeless_relic", "item_dc_spell_prism"], ["item_crellas_crozier", "item_octarine_core"]),
            _hint("gorgons_gem", "root_support_aura", "蛇发女妖宝石配合冰封打出超长控制链。", "Gorgon's Gem chains with Frostbite to lock down elites.", ["item_dc_telescope", "item_dc_arcanists_armor"], ["item_gungir", "item_guardian_greaves"]),
        ],
    },
    "dark_seer": {
        "routes": [
            _route(
                "ion_shell_brawler",
                "离子外壳近战法坦流",
                "Ion Shell Aura Tank",
                "靠魔霭面纱、旋翼/反螺旋与离子壳贴脸融化怪潮，双光环护航全队。",
                "Frontline Ion Shell aura tank melting crowds with Veil, Helix, and high armor.",
                ["法坦前排", "AOE清波", "光环核心"],
                ["Spell Tank", "AoE Clear", "Aura Core"],
                "难5+ 主推", "N5+ pick",
                ["veil_of_avernus", "counter_helix", "trample_hooves", "stormcrafters_armor"],
                [
                    _s("item_soul_ring", "前期蓝量不停壳", "Early shell mana"),
                    _s("item_mekansm", "团队回血过渡", "Builds into Greaves"),
                    _s("item_voodoo_mask", "法术吸血续航", "Early spell lifesteal"),
                ],
                [
                    _a("item_dc_giants_ring", "贴脸烫伤质变", "STR burn ring"),
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Squad magic shield"),
                    _a("item_dc_paladin_sword", "全治疗增幅", "Boosts Greaves & heal"),
                ],
                [
                    _s("item_guardian_greaves", "团队核心奶鞋", "Core team heal"),
                    _s("item_shivas_guard", "减攻速护甲AOE", "Armor + AoE slow"),
                    _s("item_bloodstone", "贴脸法术吸血", "Core wave sustain"),
                    _s("item_assault", "护甲光环加持", "Squad armor aura"),
                    _s("item_ristuls_devotion", "高难光环坦度", "Raid durability aura"),
                    _s("item_overwhelming_blink", "真空跳踩聚怪", "Combo initiation"),
                ],
                [
                    ("veil_of_avernus", "counter_helix", "聚怪反螺旋配合面纱减伤", "Pull enemies into Veil + Helix"),
                    ("trample_hooves", "stormcrafters_armor", "踏爪冲阵触发风暴护甲", "Trample pace with Stormcrafter"),
                ],
            ),
            _route(
                "vacuum_punch_combo",
                "万花筒聚怪核爆流",
                "Kaleidoscope Punch Combo",
                "依靠依什卡菲尔万花筒、量子指套与盛势闪光打出真空聚怪连环爆破。",
                "Chain Vacuum pulls with Kaleidoscope illusions and Quantum Knuckles burst.",
                ["聚怪连招", "幻象爆发", "先手控场"],
                ["Pull Combo", "Illusion Burst", "Initiation"],
                "高难推荐", "High Diff",
                ["ishkafels_kaleidoscope", "quantum_knuckles", "proximity_mine", "damathryx_belt"],
                [
                    _s("item_blink", "跳真空核心先手", "Core blink Vacuum"),
                    _s("item_kaya", "放大技能连招", "Spell damage boost"),
                    _s("item_aether_lens", "拉长真空距离", "Longer Vacuum pull"),
                ],
                [
                    _a("item_dc_havoc_hammer", "真空后击退爆发", "Follow-up knockback"),
                    _a("item_dc_spell_prism", "高频真空连招", "Vacuum/Wall CDR"),
                    _a("item_dc_timeless_relic", "延长控制+法强", "Debuff & spell amp"),
                ],
                [
                    _s("item_overwhelming_blink", "跳聚怪秒炸", "Explosive blink pull"),
                    _s("item_octarine_core", "无缝真空拉墙", "Max combo uptime"),
                    _s("item_crellas_crozier", "法爆伤害翻倍", "High spell burst"),
                    _s("item_kaya_and_sange", "减益抗性肉度", "Tougher combo play"),
                    _s("item_ultimate_scepter", "重拳晕眩质变", "Aghs punch stun"),
                ],
                [
                    ("ishkafels_kaleidoscope", "quantum_knuckles", "万花筒分身吃满量子重拳", "Kaleidoscope clones chain Knuckles"),
                    ("proximity_mine", "damathryx_belt", "真空聚怪直踩爆炸靴", "Vacuum enemies onto proximity mines"),
                ],
            ),
            _route(
                "shield_aura_support",
                "气泡护盾辅助流",
                "Barrier Support DS",
                "双鞋双盾保住核心大哥，搭配奔腾与魔杖拉扯高难机制。",
                "Pocket-protect carries with double aura boots, Wand of the Brine, and Surge kiting.",
                ["团队保镖", "驱散护盾", "稳健通关"],
                ["Carries Save", "Barrier Dispel", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["holy_persuasion", "pocket_mirror", "oyo_malt_draught", "frostbite_skull"],
                [
                    _s("item_arcane_boots", "团队蓝量电池", "Squad mana"),
                    _s("item_headdress", "前期回血光环", "Regen aura"),
                    _s("item_force_staff", "保人拉开身位", "Carry save tool"),
                ],
                [
                    _a("item_wand_of_the_brine", "气泡驱散救人", "Bubble dispel save"),
                    _a("item_necronomicon_4", "补足推进清波", "Bonus summon push"),
                    _a("item_dc_minotaur_horn", "前排防被秒杀", "Self immunity save"),
                ],
                [
                    _s("item_dc_boots_of_bearing", "全队奔腾加速", "Team speed aura"),
                    _s("item_guardian_greaves", "群体驱散回血", "Squad heal/dispel"),
                    _s("item_wind_waker", "二段救命吹风", "Clutch save item"),
                    _s("item_black_king_bar", "保命放完技能", "Guaranteed utility"),
                    _s("item_starforge", "后期补齐属性", "Late scaling"),
                ],
                [
                    ("pocket_mirror", "holy_persuasion", "袖珍镜配吊坠团队增益", "Mirror copy + squad buff"),
                    ("frostbite_skull", "arcane_bolt", "冰冻控场配天裔消耗", "Frost lock + bolt poke"),
                ],
            ),
        ],
        "hints": [
            _hint("veil_of_avernus", "ion_shell_brawler", "拿到魔霭面纱直接走贴脸法坦，血精石配巨人之戒清波飞快。", "Build spell lifesteal + Giant's Ring to tank every wave.", ["item_dc_giants_ring", "item_dc_arcanists_armor"], ["item_bloodstone", "item_shivas_guard"]),
            _hint("counter_helix", "ion_shell_brawler", "反螺旋是黑贤贴脸神技，优先叠护甲与治疗增幅。", "Stack armor and healing amp to amplify Helix frontlining.", ["item_dc_paladin_sword", "item_dc_arcanists_armor"], ["item_shivas_guard", "item_assault"]),
            _hint("ishkafels_kaleidoscope", "vacuum_punch_combo", "专属万花筒走真空核爆流，配法术棱镜无限连招。", "Rush Spell Prism & Aghs around Kaleidoscope clones.", ["item_dc_spell_prism", "item_dc_havoc_hammer"], ["item_octarine_core", "item_overwhelming_blink"]),
            _hint("proximity_mine", "vacuum_punch_combo", "真空把怪全拉到爆炸靴上，秒清整波精英。", "Vacuum packs directly onto Proximity Mines for instant wipes.", ["item_dc_timeless_relic", "item_dc_havoc_hammer"], ["item_overwhelming_blink", "item_crellas_crozier"]),
        ],
    },
    "dawnbreaker": {
        "routes": [
            _route(
                "hammer_crit_slam",
                "破晓暴击砸地流",
                "Solar Crit Slam",
                "以闪光重锤和脉冲星爆炸为核心，高爆伤星光锤一击清屏。",
                "Maximize Starbreaker crit damage with Gleaming Hammer and Pulsar Explosion.",
                ["物理爆发", "AOE清场", "前排核心"],
                ["Phys Burst", "AoE Clear", "Core Bruiser"],
                "难5+ 主推", "N5+ pick",
                ["gleaming_hammer", "pulsar_explosion", "dark_rift_scythe", "solar_battery"],
                [
                    _s("item_echo_sabre", "平滑前期过渡", "Smooth melee start"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit spike"),
                    _s("item_phase_boots", "移速切入追击", "Gap-close speed"),
                ],
                [
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee range & maim"),
                    _a("item_dc_paladin_sword", "放大被动回血", "Boosts Luminosity heal"),
                    _a("item_dc_apex", "终极力量爆发", "Massive late STR"),
                ],
                [
                    _s("item_greater_crit", "一锤清屏核心", "Massive slam crits"),
                    _s("item_harpoon", "拉怪接砸地", "Pull into Starbreaker"),
                    _s("item_assault", "减甲强化输出", "Armor shred aura"),
                    _s("item_black_king_bar", "确保锤完三段", "Uninterrupted combo"),
                    _s("item_satanic", "暴击瞬间满血", "Instant full heal"),
                    _s("item_monkey_king_bar", "防闪避保输出", "Anti-evasion tech"),
                ],
                [
                    ("gleaming_hammer", "pulsar_explosion", "重锤砸地连环脉冲核爆", "Hammer slams trigger Pulsar blasts"),
                    ("solar_battery", "dark_rift_scythe", "充能续航收割镰刀", "Battery charge fuels scythe"),
                ],
            ),
            _route(
                "sunward_aura_healer",
                "日冕护卫奶坦流",
                "Sunward Heal Tank",
                "强化向阳铠甲、暗影波与尼西埃图腾，兼顾全队治疗与前排反伤。",
                "Team-first bruiser leveraging Sunward Armor, Shadow Wave, and Nishai Totem.",
                ["团队治疗", "前排坦克", "高容错"],
                ["Team Heal", "Frontline", "Forgiving"],
                "稳健通关", "Safe Clear",
                ["sunward_armor", "shadow_wave", "nishai_totem", "bristleback"],
                [
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_sange", "状态抗性肉度", "Early tankiness"),
                    _s("item_vanguard", "格挡前期伤", "Early block"),
                ],
                [
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Squad magic shield"),
                    _a("item_dc_paladin_sword", "全治疗量质变", "Core heal amplifier"),
                    _a("item_dc_minotaur_horn", "开大保命免控", "Safe ult cast"),
                ],
                [
                    _s("item_guardian_greaves", "全队抬血驱散", "Core team heal"),
                    _s("item_shivas_guard", "高护甲+范围减速", "Armor + AoE slow"),
                    _s("item_ristuls_devotion", "顶级团队光环", "Late raid durability"),
                    _s("item_ultimate_scepter", "大招治疗翻倍", "Aghs ult heal"),
                    _s("item_sange_and_yasha", "抗控稳站前排", "Status resist"),
                ],
                [
                    ("nishai_totem", "shadow_wave", "T0图腾配祭披无限抬血", "T0 Totem + Wave keep squad topped"),
                    ("bristleback", "sunward_armor", "刺背反伤配向阳坦度", "Reflect + Sunward tank engine"),
                ],
            ),
            _route(
                "havoc_celestial_slam",
                "浩劫天火突进流",
                "Havoc Celestial Dive",
                "盛势闪光配浩劫巨锤、恶牛角与巨人之戒，高速切入连续震荡控怪。",
                "High-tempo initiation stacking STR nuke items around Celestial Hammer.",
                ["开团先手", "震荡击退", "高频技能"],
                ["Initiation", "STR Nuke", "High Tempo"],
                "高难推荐", "High Diff",
                ["trample_hooves", "veil_of_avernus", "counter_helix", "fire_remnant"],
                [
                    _s("item_blink", "跳锤开团先手", "Blink engage"),
                    _s("item_bracer", "前期撑血力量", "Cheap STR boost"),
                    _s("item_power_treads", "力量攻速平滑", "Balanced treads"),
                ],
                [
                    _a("item_dc_havoc_hammer", "力量震荡爆发", "STR slam nuke"),
                    _a("item_dc_giants_ring", "贴脸火焰灼烧", "STR burn aura"),
                    _a("item_dc_spell_prism", "高频锤子连招", "Lower Q/W/R CD"),
                ],
                [
                    _s("item_overwhelming_blink", "跳砸爆发减速", "STR blink nuke"),
                    _s("item_sange_and_yasha", "防断大招抗控", "Status resist"),
                    _s("item_assault", "团战减甲光环", "Armor shred"),
                    _s("item_berserkers_sabatons", "高攻速刷被动", "Fast Luminosity"),
                    _s("item_aghanims_shard", "魔晶自带魔免", "Key shard immunity"),
                ],
                [
                    ("trample_hooves", "counter_helix", "踩踏突进触发高频反螺旋", "Dive into packs for Helix spins"),
                    ("veil_of_avernus", "fire_remnant", "面纱增伤接火焰残影", "Veil buffer into remnant burn"),
                ],
            ),
        ],
        "hints": [
            _hint("gleaming_hammer", "hammer_crit_slam", "专属闪光重锤走暴击砸地流，大炮配五锋剑一锤清场。", "Build Daedalus & Penta-Edged Sword around Gleaming Hammer.", ["item_dc_penta_edged_sword", "item_dc_paladin_sword"], ["item_greater_crit", "item_harpoon"]),
            _hint("pulsar_explosion", "hammer_crit_slam", "脉冲星爆炸吃爆发频率，补强袭与魔晶稳住输出窗口。", "Add Assault & Shard to trigger Pulsar Explosions safely.", ["item_dc_apex", "item_dc_paladin_sword"], ["item_greater_crit", "item_black_king_bar"]),
            _hint("nishai_totem", "sunward_aura_healer", "T0 尼西埃图腾直接转奶坦光环，团队容错飙升。", "T0 Nishai Totem anchors an unkillable heal-aura frontline.", ["item_dc_paladin_sword", "item_dc_arcanists_armor"], ["item_guardian_greaves", "item_ristuls_devotion"]),
            _hint("bristleback", "sunward_aura_healer", "拿到刺背背甲优先堆护甲与魔抗盾甲，站前排反伤。", "Stack armor & Arcanist's Armor to maximize Bristleback.", ["item_dc_arcanists_armor", "item_dc_giants_ring"], ["item_shivas_guard", "item_guardian_greaves"]),
        ],
    },
    "dazzle": {
        "routes": [
            _route(
                "bad_juju_cdr_healer",
                "暗牧减CD奶神流",
                "Juju CDR Healer",
                "靠虚无徽记、基本法则之线与全能圆环实现近乎零冷却的薄葬与群奶。",
                "Abuse Bad Juju CDR with Nothl Sigil and Tether for permanent graves and team heals.",
                ["团队救主", "极致减CD", "稳健通关"],
                ["Team Save", "Max CDR", "Safe Clear"],
                "难5+ 主推", "N5+ pick",
                ["nothl_sigil", "tether", "purification", "gravediggers_cloak"],
                [
                    _s("item_arcane_boots", "全队回蓝起步", "Squad mana battery"),
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_aether_lens", "远距薄葬救人", "Safe grave range"),
                ],
                [
                    _a("item_dc_spell_prism", "减CD薄葬无缝", "Lower all cooldowns"),
                    _a("item_wand_of_the_brine", "气泡驱散双保", "Bubble save + dispel"),
                    _a("item_dc_telescope", "远距施法光环", "Squad cast range"),
                ],
                [
                    _s("item_guardian_greaves", "高频群奶驱散", "Low-CD team heal"),
                    _s("item_octarine_core", "核心冷却压缩", "Core CDR item"),
                    _s("item_dc_boots_of_bearing", "团队移速光环", "Team speed aura"),
                    _s("item_wind_waker", "二段救命吹风", "Extra save tool"),
                    _s("item_caduceus", "全能治疗增幅", "Amplify team sustain"),
                    _s("item_ultimate_scepter", "暗影波弹射质变", "Core Aghs upgrade"),
                ],
                [
                    ("tether", "purification", "连线配洗礼无限群奶清波", "Tether + Purification heal-bomb waves"),
                    ("nothl_sigil", "gravediggers_cloak", "专属双件拉满保人容错", "Signature save & CDR pairing"),
                ],
            ),
            _route(
                "dezun_ward_dps",
                "德尊咒术法爆流",
                "Dezun Ward DPS",
                "利用德尊护符、咒术兰华与巫毒法杖叠加减甲和暗影波爆发。",
                "Turn Dazzle into a minus-armor caster with Dezun Charm, Hexbloom, and Death Ward.",
                ["法术输出", "群体减甲", "清波加快"],
                ["Spell DPS", "Armor Shred", "Fast Clear"],
                "高难推荐", "High Diff",
                ["dezun_charm", "hexbloom_orchid", "death_ward", "overload"],
                [
                    _s("item_void_stone", "回蓝支撑高频波", "Mana sustain"),
                    _s("item_phylactery", "技能额外消耗", "Early poke damage"),
                    _s("item_aether_lens", "安全位置挂毒", "Safe cast distance"),
                ],
                [
                    _a("item_dc_timeless_relic", "延长毒+法强", "Debuff & spell amp"),
                    _a("item_dc_trident", "全能法系加成", "Tri-stat spike"),
                    _a("item_necronomicon_4", "配合减甲推怪", "Summons shred armor"),
                ],
                [
                    _s("item_octarine_core", "高频毒+巫毒棒", "Spam poison & ward"),
                    _s("item_ultimate_scepter", "神杖暗影波弹人", "Aghs Shadow Wave DPS"),
                    _s("item_aghanims_shard", "魔晶妖术控场", "Key hex control"),
                    _s("item_arcane_blink", "快速切入降CD", "Fast cast cadence"),
                    _s("item_starforge", "大后期输出上限", "Ultra-late scaling"),
                ],
                [
                    ("dezun_charm", "death_ward", "暗影波套物理盾，死亡守卫清场", "Shield allies with Shadow Wave while Death Ward attacks"),
                    ("hexbloom_orchid", "overload", "咒术兰华高频触发闪电", "Hexbloom chains Overload arcs"),
                ],
            ),
            _route(
                "crit_poison_carry",
                "减甲暴击物理流",
                "Armor-Shred Crit",
                "依托剧毒叠加减甲配三叉戟与大炮，远程点射补足团队打 Boss 火力。",
                "Exploit Bad Juju minus-armor stacks with Daedalus and Hurricane Pike.",
                ["物理补输出", "远程点射", "趣味强力"],
                ["Phys Carry", "Ranged DPS", "Fun Off-Meta"],
                "趣味高伤", "High Burst",
                ["gorgons_gem", "tailwind", "healing_hammer", "clasureme_cloak"],
                [
                    _s("item_lesser_crit", "前期暴击过渡", "Early crit start"),
                    _s("item_dragon_lance", "安全输出距离", "Range buffer"),
                    _s("item_power_treads", "平滑攻速属性", "Balanced treads"),
                ],
                [
                    _a("item_dc_trident", "三属性物理质变", "Tri-stat carry item"),
                    _a("item_watchers_gaze", "石化保输出环境", "AoE petrify self-peel"),
                    _a("item_dc_force_boots", "驱散风筝保命", "Dispel kite tool"),
                ],
                [
                    _s("item_greater_crit", "减甲配高爆伤害", "Huge shred crits"),
                    _s("item_hurricane_pike", "拉开身位输出", "Positioning tool"),
                    _s("item_black_king_bar", "站桩安全平A", "Safe DPS window"),
                    _s("item_ultimate_scepter", "波+攻击联动", "Aghs attack synergy"),
                    _s("item_starforge", "后期全能毕业", "Late carry slot"),
                ],
                [
                    ("gorgons_gem", "tailwind", "石化站桩配顺风高攻速", "Petrify window + Tailwind speed"),
                    ("healing_hammer", "clasureme_cloak", "完人之锤兼顾续航与法抗", "Sustain hammer + cloak defense"),
                ],
            ),
        ],
        "hints": [
            _hint("nothl_sigil", "bad_juju_cdr_healer", "核心虚无徽记配法术棱镜和玲珑心，薄葬几乎不断档。", "Stack Spell Prism + Octarine around Nothl Sigil for nonstop saves.", ["item_dc_spell_prism", "item_wand_of_the_brine"], ["item_guardian_greaves", "item_octarine_core"]),
            _hint("tether", "bad_juju_cdr_healer", "拿到基本法则之线，全队治疗直接翻倍，走辅助流稳通。", "Tether doubles your squad healing ceiling in high diff.", ["item_dc_spell_prism", "item_dc_telescope"], ["item_guardian_greaves", "item_caduceus"]),
            _hint("death_ward", "dezun_ward_dps", "巫毒法杖配合暗牧减甲，转德尊法爆流清怪极快。", "Pivot to Dezun Ward DPS to pair armor shred with Death Ward.", ["item_dc_timeless_relic", "item_necronomicon_4"], ["item_octarine_core", "item_ultimate_scepter"]),
            _hint("dezun_charm", "dezun_ward_dps", "德尊护符让暗影波给友军加物理护盾。神杖让暗影波还能弹向敌人并触发攻击。", "Dezun Charm adds a physical barrier to Shadow Wave heals. Scepter adds enemy bounces and attacks.", ["item_dc_timeless_relic", "item_dc_trident"], ["item_ultimate_scepter", "item_aghanims_shard"]),
        ],
    },
    "gyrocopter": {
        "routes": [
            _route(
                "flak_glaive_turret",
                "月刃高射清屏流",
                "Moon Glaive Flak",
                "T0 银夜战刃配基恩信标、火箭装置，高射炮全屏弹射清怪第一梯队。",
                "T0 Moon Glaive + turrets turn Flak Cannon into full-screen bouncing devastation.",
                ["全屏弹射", "清波神级", "物理主C"],
                ["Full-Screen Bounce", "Top Clear", "Phys Carry"],
                "难5+ 主推", "N5+ pick",
                ["moon_glaive", "deploy_turrets", "eldwurms_heart", "rocket_rig"],
                [
                    _s("item_dragon_lance", "提前安全射程", "Safe range opener"),
                    _s("item_maelstrom", "加速前期刷钱", "Early farm speed"),
                    _s("item_lesser_crit", "高射暴击前置", "Flak crit base"),
                ],
                [
                    _a("item_dc_ballista", "击退保命+射程", "Knockback + range"),
                    _a("item_dc_vindicators_axe", "狂战攻速爆发", "Active IAS burst"),
                    _a("item_dc_apex", "终极敏捷质变", "Late AGI ceiling"),
                ],
                [
                    _s("item_greater_crit", "全屏弹射暴击", "Bounce crit wipe"),
                    _s("item_satanic", "高射一口回满", "Instant Flak heal"),
                    _s("item_butterfly", "攻速闪避拉满", "IAS + evasion"),
                    _s("item_hurricane_pike", "推开突脸怪", "Self-peel pike"),
                    _s("item_black_king_bar", "站桩开炮防控", "Uninterrupted DPS"),
                    _s("item_starforge", "大后期终极件", "Ultra-late spike"),
                ],
                [
                    ("moon_glaive", "deploy_turrets", "月刃弹射与炮台同时扫屏", "Glaives and beacons wipe entire arenas"),
                    ("eldwurms_heart", "jaw_of_the_vile", "龙心叠加邪恶之颚破防", "Heavy stacking shred per bounce"),
                ],
            ),
            _route(
                "napalm_missile_caster",
                "燃油飞弹法爆流",
                "Napalm Missile Caster",
                "利用燃油阵列、天裔之杖与闪电帽，靠技能减 CD 无缝轰炸。",
                "Spell-heavy Gyro combining Napalm Array, Arcane Bolt, and Overload resets.",
                ["法术轰炸", "AOE灼烧", "减CD循环"],
                ["Spell Barrage", "Burn AoE", "CDR Loop"],
                "高难推荐", "High Diff",
                ["napalm_array", "arcane_bolt", "overload", "lightning_hands"],
                [
                    _s("item_kaya", "法强与蓝耗", "Spell amp & mana"),
                    _s("item_aether_lens", "安全甩飞弹", "Cast range boost"),
                    _s("item_arcane_boots", "前期回蓝支撑", "Mana sustain"),
                ],
                [
                    _a("item_dc_spell_prism", "飞弹导弹无缝", "Core spell CDR"),
                    _a("item_dc_timeless_relic", "灼烧减速延长", "Burn & slow amp"),
                    _a("item_dc_paladin_sword", "法血续航保底", "Heal sustain"),
                ],
                [
                    _s("item_octarine_core", "极致冷却缩减", "Max barrage uptime"),
                    _s("item_kaya_and_sange", "法强+肉度抗控", "Tanky spell amp"),
                    _s("item_shivas_guard", "高甲减疗减速", "Armor + AoE slow"),
                    _s("item_ultimate_scepter", "侧翼炮手质变", "Aghs bonus gunner"),
                    _s("item_wind_waker", "拉扯保命吹风", "Emergency escape"),
                ],
                [
                    ("napalm_array", "arcane_bolt", "燃油易伤大幅强化天裔伤害", "Napalm amps Arcane Bolt bursts"),
                    ("lightning_hands", "overload", "高频电击触发闪电帽连锁", "Rapid hits chain Overload"),
                ],
            ),
            _route(
                "wingman_single_boss",
                "僚机侧炮打Boss流",
                "Wingman Boss Shred",
                "僚机徽章与飞行员电台配圣剑级攻速暴击，专注融化高难单体 Boss。",
                "Pair Wingman Badge and Aviator's Radio with pure IAS/shred for boss killing.",
                ["单体秒Boss", "高攻速", "功能增伤"],
                ["Boss Shred", "High IAS", "Utility Amp"],
                "稳健通关", "Safe Clear",
                ["wingmans_badge", "aviators_radio", "strygwyrs_tooth", "old_pebble"],
                [
                    _s("item_maelstrom", "雷锤前置过渡", "IAS + proc base"),
                    _s("item_lifesteal", "前期吸血站桩", "Sustain opener"),
                    _s("item_hyperstone", "银月前置攻速", "Raw IAS ramp"),
                ],
                [
                    _a("item_dc_elven_tunic", "攻速闪避双修", "IAS + dodge"),
                    _a("item_dc_princes_knife", "周期变羊控精英", "Hex proc control"),
                    _a("item_slippers_of_the_abyss", "移速拉扯风筝", "Kiting mobility"),
                ],
                [
                    _s("item_mjollnir", "高攻速闪电链", "Top IAS weapon"),
                    _s("item_skadi", "减速限疗打Boss", "Boss slow & anti-heal"),
                    _s("item_monkey_king_bar", "无视闪避必中", "True Strike DPS"),
                    _s("item_moon_shard", "极致攻速触发", "Pure attack speed"),
                    _s("item_hydras_breath", "毒伤范围破甲", "Poison splash"),
                ],
                [
                    ("wingmans_badge", "aviators_radio", "双专属强化侧翼火力", "Dual signature gunner buff"),
                    ("strygwyrs_tooth", "old_pebble", "獠牙回血配老石头稳控", "Sustain + stun control"),
                ],
            ),
        ],
        "hints": [
            _hint("moon_glaive", "flak_glaive_turret", "T0 银夜战刃让飞机清波效率封神，直奔大炮+弩炮。", "T0 Moon Glaive makes Gyro a top clearer; rush Daedalus & Ballista.", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_greater_crit", "item_satanic"]),
            _hint("deploy_turrets", "flak_glaive_turret", "基恩信标+高射炮台双倍铺场，后期补撒旦稳站桩。", "Double-down on arena coverage with Satanic & BKB.", ["item_dc_ballista", "item_dc_apex"], ["item_satanic", "item_butterfly"]),
            _hint("eldwurms_heart", "flak_glaive_turret", "斯莱瑞克之心完美放大弹射收益，配雷锤攻速拉满。", "Eldwurm's Heart multiplies every bounce; add Mjollnir.", ["item_dc_vindicators_axe", "item_dc_ballista"], ["item_mjollnir", "item_greater_crit"]),
            _hint("napalm_array", "napalm_missile_caster", "燃油阵列转法爆流，法术棱镜配玲珑心技能放不停。", "Switch to Napalm Caster with Spell Prism & Octarine.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_octarine_core", "item_kaya_and_sange"]),
        ],
    },
    "hoodwink": {
        "routes": [
            _route(
                "acorn_crit_turret",
                "橡果暴击炮台流",
                "Acorn Crit Turret",
                "种子连发器配侧翼机枪与基恩信标，用大炮和绝刃把橡果弹射成核弹。",
                "Turn Acorn Shot into bouncing crit bombs backed by Seed Repeater and turrets.",
                ["弹射暴击", "远程炮台", "清波神级"],
                ["Bounce Crit", "Turret DPS", "Top Clear"],
                "难5+ 主推", "N5+ pick",
                ["seed_repeater", "side_gunner", "deploy_turrets", "blade_dance"],
                [
                    _s("item_lesser_crit", "橡果暴击核心", "Early Acorn crits"),
                    _s("item_maelstrom", "弹射触发闪电", "Chain proc opener"),
                    _s("item_dragon_lance", "安全输出射程", "Range safety"),
                ],
                [
                    _a("item_dc_khanda", "橡果爆击翻倍", "Acorn burst spike"),
                    _a("item_dc_ballista", "击退保命+射程", "Knockback + range"),
                    _a("item_dc_spell_prism", "无限橡果循环", "Spam Acorn CD"),
                ],
                [
                    _s("item_greater_crit", "核心橡果核爆", "Core bounce crit"),
                    _s("item_mjollnir", "高频触发闪电", "Chain proc scaling"),
                    _s("item_hurricane_pike", "拉开身位拉扯", "Anti-dive mobility"),
                    _s("item_ultimate_scepter", "一击必杀补伤", "Aghs decoy burst"),
                    _s("item_hydras_breath", "范围毒伤溅射", "Poison AoE spread"),
                    _s("item_starforge", "后期全能升阶", "Late finisher"),
                ],
                [
                    ("seed_repeater", "side_gunner", "连发橡果与机枪铺满弹道", "Repeater + Gunner blanket the wave"),
                    ("deploy_turrets", "blade_dance", "信标炮台享受暴击加成", "Turrets scale with Blade Dance crits"),
                ],
            ),
            _route(
                "sniper_ult_burst",
                "狙镜神杖爆发流",
                "Sharpshooter Burst",
                "围绕松鼠瞄准镜与永恒遗物强化一击必杀与捆树控制，秒杀精英 Boss。",
                "Maximize Sharpshooter boss snipes with Squirrel Scope, Timeless Relic, and Khanda.",
                ["超远狙杀", "控制秒Boss", "法物双修"],
                ["Long Snipe", "Boss Control", "Hybrid Burst"],
                "高难推荐", "High Diff",
                ["squirrel_scope", "arcane_bolt", "gorgons_gem", "old_pebble"],
                [
                    _s("item_phylactery", "绝刃前置增伤", "Builds into Khanda"),
                    _s("item_yasha", "机动拉扯走位", "Kiting speed"),
                    _s("item_kaya", "强化神杖爆发", "Spell burst amp"),
                ],
                [
                    _a("item_dc_timeless_relic", "延长束缚+法强", "Bushwhack + ult amp"),
                    _a("item_dc_telescope", "施法射程光环", "Massive cast range"),
                    _a("item_dc_khanda", "大招联动核爆", "Sharpshooter nuke"),
                ],
                [
                    _s("item_yasha_and_kaya", "法强移速双修", "Hybrid burst core"),
                    _s("item_octarine_core", "缩短狙击冷却", "Fast snipe cycle"),
                    _s("item_crellas_crozier", "法系爆发上限", "Major spell amp"),
                    _s("item_swift_blink", "拉开安全狙位", "Safe snipe blink"),
                    _s("item_wind_waker", "危急吹风保命", "Clutch save tool"),
                ],
                [
                    ("squirrel_scope", "arcane_bolt", "远距瞄准配天裔连发秒精英", "Scoped snipes follow up Arcane Bolt"),
                    ("gorgons_gem", "old_pebble", "石化配晕眩锁死高难 Boss", "Chain-CC bosses for full charge"),
                ],
            ),
            _route(
                "trap_caltrop_kite",
                "铁蒺藜地雷风筝流",
                "Caltrop Mine Kiter",
                "针叶铁蒺藜、强盗之网与爆炸靴形成减速雷区，边跑边清安全无伤。",
                "Control arenas with caltrops, Bandits' Net, and Proximity Mines while kiting.",
                ["风筝减速", "雷区控场", "高容错"],
                ["Kite Slow", "Mine Control", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["conifer_caltrops", "bandits_net", "proximity_mine", "death_ward"],
                [
                    _s("item_rod_of_atos", "缚灵索前置", "Root setup"),
                    _s("item_force_staff", "推推拉扯身位", "Kiting save"),
                    _s("item_arcane_boots", "团队回蓝续航", "Mana sustain"),
                ],
                [
                    _a("item_watchers_gaze", "防贴脸群体石化", "Anti-dive petrify"),
                    _a("item_dc_force_boots", "解控高速风筝", "Dispel & reposition"),
                    _a("item_dc_trickster_cloak", "隐身规避集火", "Stealth escape"),
                ],
                [
                    _s("item_gungir", "大范围缚灵控场", "AoE root trap"),
                    _s("item_guardian_greaves", "团队续航驱散", "Squad heal/dispel"),
                    _s("item_octarine_core", "无限铺设陷阱", "Trap spam CDR"),
                    _s("item_black_king_bar", "关键防被秒杀", "Safe late game"),
                    _s("item_caduceus", "团队光环增益", "Aura utility"),
                ],
                [
                    ("conifer_caltrops", "proximity_mine", "铁蒺藜减速把怪粘在雷上", "Caltrops trap packs on mines"),
                    ("bandits_net", "death_ward", "强盗网定身吃满巫毒法杖", "Net holds elites inside ward"),
                ],
            ),
        ],
        "hints": [
            _hint("seed_repeater", "acorn_crit_turret", "种子连发器直走橡果暴击流，绝刃配大炮清屏效率爆炸。", "Build Khanda & Daedalus to abuse Seed Repeater bounces.", ["item_dc_khanda", "item_dc_ballista"], ["item_greater_crit", "item_mjollnir"]),
            _hint("deploy_turrets", "acorn_crit_turret", "T0 基恩信标完美兼容松鼠，补法术棱镜加速铺台。", "Add Spell Prism & Mjollnir around T0 Beacon turrets.", ["item_dc_spell_prism", "item_dc_ballista"], ["item_mjollnir", "item_greater_crit"]),
            _hint("squirrel_scope", "sniper_ult_burst", "松鼠瞄准镜主打超远爆发，优先永恒遗物与望远镜。", "Lean into Sharpshooter burst with Timeless Relic & Telescope.", ["item_dc_timeless_relic", "item_dc_telescope"], ["item_yasha_and_kaya", "item_octarine_core"]),
            _hint("conifer_caltrops", "trap_caltrop_kite", "铁蒺藜配爆炸靴形成无解风筝雷区，高难容错极高。", "Pair Caltrops with Proximity Mines and Gleipnir for safe clears.", ["item_dc_force_boots", "item_watchers_gaze"], ["item_gungir", "item_octarine_core"]),
        ],
    },
    "invoker": {
        "routes": [
            _route(
                "multicast_spell_storm",
                "幸运胫骨多重法爆流",
                "Multicast Spell Storm",
                "T0 阿格隆幸运胫骨配合卡尔 10 技能，天火陨石多重连发直接烧穿屏幕。",
                "T0 Lucky Tibia makes every Invoker spell multicast for apocalyptic meteor storms.",
                ["多重施法", "全屏法爆", "版本答案"],
                ["Multicast", "Screen Wipe", "Meta Core"],
                "难5+ 主推", "N5+ pick",
                ["aggrons_lucky_tibia", "emberfall_gauntlets", "meteoric_lodestone", "arcane_bolt"],
                [
                    _s("item_kaya", "法强蓝量起步", "Early spell amp"),
                    _s("item_arcane_boots", "前期蓝耗支撑", "Mana sustain"),
                    _s("item_blink", "走位调整陨石角", "Angle setup blink"),
                ],
                [
                    _a("item_dc_spell_prism", "首合减CD多重连招", "Max multicast uptime"),
                    _a("item_dc_timeless_relic", "控制延长+法强", "Longer tornado/deafen"),
                    _a("item_dc_devils_will", "极限法爆上限", "Peak caster damage"),
                ],
                [
                    _s("item_octarine_core", "技能永动核心", "Permanent combo loop"),
                    _s("item_refresher", "双倍天火陨石", "Double cataclysm"),
                    _s("item_crellas_crozier", "法伤极致放大", "Core spell amp"),
                    _s("item_shivas_guard", "减疗减速聚怪", "AoE slow + armor"),
                    _s("item_bloodstone", "法术吸血站场", "Spell lifesteal tank"),
                    _s("item_ultimate_scepter", "神杖冰火雷质变", "Core Aghs upgrade"),
                ],
                [
                    ("aggrons_lucky_tibia", "emberfall_gauntlets", "多重陨石配聚焦透镜融化全屏", "Multicast meteors amplified by Emberfall"),
                    ("meteoric_lodestone", "fatal_bonds", "三重天球连环锁定增伤", "Lodestone chains with Fatal Bonds"),
                ],
            ),
            _route(
                "frost_lightning_control",
                "极寒雷电永控流",
                "Frost-Storm Control",
                "塞卓昂四重碎片配闪电将军与霜燃颅骨，把怪潮永久冻在吹风雷暴里。",
                "Chain Frostbound Compass, Frostbite Skull, and Overload for perpetual AoE lockdown.",
                ["群体永控", "冰雷辅助", "高难稳通"],
                ["AoE Lockdown", "Frost-Storm", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["frostbound_compass", "frostbite_skull", "overload", "gorgons_gem"],
                [
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_rod_of_atos", "缚灵索前置", "Early root tool"),
                    _s("item_aether_lens", "超远施法保命", "Long safe range"),
                ],
                [
                    _a("item_dc_telescope", "团队施法距离", "Squad cast range"),
                    _a("item_dc_timeless_relic", "吹风冻结翻倍", "Extended disable"),
                    _a("item_dc_force_boots", "驱散走位风筝", "Dispel mobility"),
                ],
                [
                    _s("item_gungir", "群缠接磁暴", "AoE root into EMP"),
                    _s("item_guardian_greaves", "全队续航驱散", "Team heal + dispel"),
                    _s("item_octarine_core", "冰墙吹风不断", "Nonstop CC cycle"),
                    _s("item_wind_waker", "保命风筝拉扯", "Clutch self-save"),
                    _s("item_ethereal_blade", "虚灵增伤救人", "Amp + save utility"),
                ],
                [
                    ("frostbound_compass", "frostbite_skull", "专属碎片联动霜燃颅骨永冻", "Compass stacks deep freeze duration"),
                    ("overload", "lightning_hands", "高频法术触发双重雷电", "Double lightning chain procs"),
                ],
            ),
            _route(
                "exort_aura_summon",
                "火人光环推进流",
                "Forge Aura Push",
                "冥灵书配金辉光环与邪阳之镜，火人召唤大军配血棘融化高难单体 Boss。",
                "Empower Forge Spirits and Necronomicon units with Gong, Solar Mirror, and Bloodthorn.",
                ["召唤大军", "光环推进", "破甲打Boss"],
                ["Summon Army", "Aura Push", "Boss Melt"],
                "趣味高伤", "High Burst",
                ["resounding_gong", "solar_mirror", "curiosity", "stormcrafters_armor"],
                [
                    _s("item_orchid", "血棘前置增伤", "Builds into Bloodthorn"),
                    _s("item_necronomicon", "前期召唤推进", "Early push unit"),
                    _s("item_dragon_lance", "远程安全补刀", "Safe positioning"),
                ],
                [
                    _a("item_necronomicon_4", "召唤大军成型", "4th-tier summon core"),
                    _a("item_dc_trident", "全能三修面板", "Tri-stat carry boost"),
                    _a("item_dc_ballista", "远程击退风筝", "Knockback safety"),
                ],
                [
                    _s("item_bloodthorn", "全召唤物必暴", "All summons crit"),
                    _s("item_hurricane_pike", "拉开身位输出", "Self-peel range"),
                    _s("item_refresher", "双倍火人天火", "Double summon army"),
                    _s("item_black_king_bar", "保命站桩输出", "Safe fight window"),
                    _s("item_starforge", "大后期终极件", "Ultra-late scaling"),
                ],
                [
                    ("resounding_gong", "solar_mirror", "金辉光环配邪阳镜全队增益", "Gong aura reflected by Solar Mirror"),
                    ("curiosity", "stormcrafters_armor", "法杖配风暴护甲补足坦度", "Staff burst + Stormcrafter armor"),
                ],
            ),
        ],
        "hints": [
            _hint("aggrons_lucky_tibia", "multicast_spell_storm", "T0 幸运胫骨是卡尔绝对质变件，立刻冲法术棱镜+刷新球！", "T0 Lucky Tibia breaks Invoker! Rush Spell Prism & Refresher.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_octarine_core", "item_refresher"]),
            _hint("emberfall_gauntlets", "multicast_spell_storm", "聚焦透镜大幅拉高陨石天火伤害，配血精石站场轰炸。", "Stack Emberfall with Bloodstone and Crella's Crozier.", ["item_dc_spell_prism", "item_dc_devils_will"], ["item_crellas_crozier", "item_bloodstone"]),
            _hint("frostbound_compass", "frost_lightning_control", "四重碎片走冰雷永控流，补永恒遗物与望远镜。", "Play Frost-Storm Control with Timeless Relic & Telescope.", ["item_dc_timeless_relic", "item_dc_telescope"], ["item_gungir", "item_octarine_core"]),
            _hint("resounding_gong", "exort_aura_summon", "金辉光环适合走火人冥灵书推进流，补血棘让召唤物暴击。", "Empower summons with Necronomicon 4 and Bloodthorn.", ["item_necronomicon_4", "item_dc_trident"], ["item_bloodthorn", "item_refresher"]),
        ],
    },
    "keeper_of_the_light": {
        "routes": [
            _route(
                "chakra_cdr_battery",
                "光法查克拉永动流",
                "Chakra CDR Battery",
                "念珠+天界鞍座+法术棱镜，全队技能冷却拉满同时冲击波连发清波。",
                "Infinite team mana & CDR battery using Prayer Beads, Saddle, and Spell Prism.",
                ["团队永动机", "极致减CD", "稳健主推"],
                ["Team Battery", "Max CDR", "Meta Pick"],
                "难5+ 主推", "N5+ pick",
                ["prayer_beads", "celestial_saddle", "sanctified_shroud", "tether"],
                [
                    _s("item_arcane_boots", "全队启动蓝量", "Early team mana"),
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_aether_lens", "超远波与加蓝", "Safe cast range"),
                ],
                [
                    _a("item_dc_spell_prism", "查克拉无限刷新", "Peak CDR core"),
                    _a("item_dc_telescope", "全队施法距离", "Team range aura"),
                    _a("item_wand_of_the_brine", "气泡驱散救人", "Bubble dispel save"),
                ],
                [
                    _s("item_guardian_greaves", "高频群奶驱散", "Squad heal + dispel"),
                    _s("item_octarine_core", "光波无缝衔接", "Nonstop Illuminate"),
                    _s("item_dc_boots_of_bearing", "移速攻速光环", "Team speed aura"),
                    _s("item_ristuls_devotion", "高难光环坦度", "Raid aura defense"),
                    _s("item_wind_waker", "保命救人吹风", "Clutch save item"),
                    _s("item_ultimate_scepter", "鬼火神杖群控", "Aghs Will-o-Wisp"),
                ],
                [
                    ("prayer_beads", "celestial_saddle", "双专属让全队技能零空窗", "Dual signature cooldown battery"),
                    ("tether", "sanctified_shroud", "连线回血配神圣法衣护盾", "Tether sustain + Shroud shield"),
                ],
            ),
            _route(
                "wisp_beam_nuker",
                "天裔圣光清屏流",
                "Arcane Light Nuker",
                "依托巫师法杖、天裔之杖与血精石，让冲击波兼具高额爆发与团奶。",
                "Turn Illuminate into a high-damage healing cannon with Wizard's Staff & Bloodstone.",
                ["法系AOE", "波疗一体", "高难推荐"],
                ["Spell AoE", "Heal-Nuke", "High Diff"],
                "高难推荐", "High Diff",
                ["wizards_staff", "arcane_bolt", "shadow_wave", "veil_of_avernus"],
                [
                    _s("item_kaya", "法强与节能", "Early spell amp"),
                    _s("item_voodoo_mask", "法术吸血续航", "Spell lifesteal"),
                    _s("item_void_stone", "回蓝不缺波", "Mana regen base"),
                ],
                [
                    _a("item_dc_timeless_relic", "鬼火时长+法强", "Debuff & spell amp"),
                    _a("item_dc_devils_will", "极限法术伤害", "Max nuke ceiling"),
                    _a("item_dc_paladin_sword", "放大冲击波奶量", "Boosts heal amount"),
                ],
                [
                    _s("item_crellas_crozier", "冲击波核爆", "Major spell amp"),
                    _s("item_bloodstone", "站场法术吸血", "Wave tank sustain"),
                    _s("item_shivas_guard", "减疗减速护甲", "Armor + AoE slow"),
                    _s("item_arcane_blink", "快放缩CD走位", "Fast combo blink"),
                    _s("item_starforge", "后期全能升阶", "Late power spike"),
                ],
                [
                    ("wizards_staff", "arcane_bolt", "巫师法杖配天裔持续轰炸", "Staff amplifies constant bolts"),
                    ("shadow_wave", "veil_of_avernus", "祭披回血搭面纱安全波怪", "Wave sustain + Veil buffer"),
                ],
            ),
            _route(
                "turret_control_zone",
                "信标致盲控场流",
                "Beacon Blind Zone",
                "利用基恩信标、霜燃颅骨与缚灵索建立阵地防线，控死所有突脸怪。",
                "Zone every wave with T0 Beacons, Frostbite Skull, and Gleipnir roots.",
                ["阵地防守", "召唤清场", "安全风筝"],
                ["Zone Defense", "Turret Clear", "Safe Kite"],
                "稳健通关", "Safe Clear",
                ["deploy_turrets", "frostbite_skull", "purification", "gorgons_gem"],
                [
                    _s("item_rod_of_atos", "缚灵索前置", "Early root tool"),
                    _s("item_force_staff", "拉扯风筝保命", "Kite & save"),
                    _s("item_arcane_boots", "前期回蓝过渡", "Mana opener"),
                ],
                [
                    _a("item_necronomicon_4", "召唤防线扩容", "Extra summon DPS"),
                    _a("item_dc_arcanists_armor", "团队护盾魔抗", "Armor shield aura"),
                    _a("item_dc_trickster_cloak", "隐身规避仇恨", "Stealth safety"),
                ],
                [
                    _s("item_gungir", "大范围缚灵", "AoE root zone"),
                    _s("item_guardian_greaves", "团队续航驱散", "Squad heal"),
                    _s("item_octarine_core", "无限炮台致盲", "Max turret uptime"),
                    _s("item_black_king_bar", "保命放完控制", "Safe casting"),
                    _s("item_aghanims_shard", "魔晶性价比高", "High-value shard"),
                ],
                [
                    ("deploy_turrets", "frostbite_skull", "冰冻控怪让炮台满额输出", "Frozen mobs melt to beacons"),
                    ("purification", "gorgons_gem", "洗礼护盾搭宝石反手石化", "Shield + petrify counterplay"),
                ],
            ),
        ],
        "hints": [
            _hint("prayer_beads", "chakra_cdr_battery", "念珠直接走查克拉永动辅助，全队减 CD 质变起飞。", "Prayer Beads enable nonstop squad CDR; rush Spell Prism.", ["item_dc_spell_prism", "item_dc_telescope"], ["item_guardian_greaves", "item_octarine_core"]),
            _hint("deploy_turrets", "turret_control_zone", "T0 基恩信标配查克拉双倍铺台，补冥灵书稳通。", "Double-deploy T0 Beacons via Chakra and add Necro 4.", ["item_necronomicon_4", "item_dc_spell_prism"], ["item_octarine_core", "item_gungir"]),
            _hint("wizards_staff", "wisp_beam_nuker", "巫师法杖转天裔法爆流，克莱拉牧杖拉满冲击波伤害。", "Shift to Arcane Light Nuker with Crella's Crozier.", ["item_dc_timeless_relic", "item_dc_devils_will"], ["item_crellas_crozier", "item_bloodstone"]),
            _hint("tether", "chakra_cdr_battery", "连线让光法兼具回蓝与巨额抬血，高难队友最爱。", "Tether + Greaves keep the entire raid alive.", ["item_wand_of_the_brine", "item_dc_spell_prism"], ["item_guardian_greaves", "item_ristuls_devotion"]),
        ],
    },
    "kez": {
        "routes": [
            _route(
                "katana_crit_cleave",
                "太刀暴击分裂流",
                "Katana Crit Cleave",
                "狂战斧+大炮+陆行太刀机制，高爆伤流血斩杀精英与 Boss。",
                "Heavy Sai/Katana crit-cleave blending Battle Fury, Daedalus, and Talon sustain.",
                ["物理爆发", "分裂清波", "高难主推"],
                ["Phys Burst", "Cleave Clear", "Meta Pick"],
                "难5+ 主推", "N5+ pick",
                ["adepts_talon", "resonant_uchigatana", "blade_dance", "shadowhawks_charm"],
                [
                    _s("item_bfury", "清波刷钱核心", "Core cleave farm"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit spike"),
                    _s("item_power_treads", "敏捷攻速平滑", "AGI attack speed"),
                ],
                [
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee range & maim"),
                    _a("item_dc_vindicators_axe", "狂战攻速爆发", "Active IAS burst"),
                    _a("item_dc_paladin_sword", "回血续航保底", "Lifesteal sustain"),
                ],
                [
                    _s("item_greater_crit", "流血暴击秒怪", "Core Katana crits"),
                    _s("item_satanic", "高爆发满血吸", "Clutch lifesteal"),
                    _s("item_skadi", "减速限疗粘人", "Boss slow & shred"),
                    _s("item_black_king_bar", "防控制断输出", "Safe combo window"),
                    _s("item_butterfly", "敏捷闪避攻速", "AGI evasion core"),
                    _s("item_swift_blink", "爆发切入收割", "Dive & reposition"),
                ],
                [
                    ("resonant_uchigatana", "blade_dance", "共鸣打刀叠尤涅若暴击融化 Boss", "Uchigatana echoes stack Blade Dance crits"),
                    ("adepts_talon", "shadowhawks_charm", "招架格挡配隼影高容错", "Parry block + Shadowhawk tempo"),
                ],
            ),
            _route(
                "sai_lightning_proc",
                "双钗攻速闪电流",
                "Sai Lightning Proc",
                "利用克洛老伙计与邪恶之颚高频触发雷神之锤和亲王短刀控制。",
                "Abuse rapid Sai attacks to spam Mjollnir procs and Prince's Knife hexes.",
                ["超高攻速", "闪电特效", "打Boss强"],
                ["Max IAS", "Proc Storm", "Boss DPS"],
                "高难推荐", "High Diff",
                ["kraws_old_faithful", "jaw_of_the_vile", "strygwyrs_tooth", "old_pebble"],
                [
                    _s("item_maelstrom", "特效清波起手", "Lightning opener"),
                    _s("item_yasha", "移速攻速成长", "Tempo IAS"),
                    _s("item_lifesteal", "基础站撸吸血", "Early sustain"),
                ],
                [
                    _a("item_dc_princes_knife", "高频变羊控怪", "Frequent hex proc"),
                    _a("item_dc_elven_tunic", "攻速闪避兼备", "IAS + evasion"),
                    _a("item_dc_trident", "全能三修面板", "Tri-stat carry spike"),
                ],
                [
                    _s("item_mjollnir", "双钗特效核心", "Core proc weapon"),
                    _s("item_moon_shard", "极致攻速叠层", "Pure attack speed"),
                    _s("item_manta", "幻象同步触发", "Illusion proc boost"),
                    _s("item_harpoon", "贴脸追击减速", "Gap close + slow"),
                    _s("item_berserkers_sabatons", "疯狗移速攻速", "Relentless chase"),
                ],
                [
                    ("kraws_old_faithful", "jaw_of_the_vile", "双钗连击快速叠满破防", "Rapid hits stack Jaw shred"),
                    ("strygwyrs_tooth", "old_pebble", "獠牙吸血配老石头控场", "Lifesteal + stun lock"),
                ],
            ),
            _route(
                "parry_tank_cdr",
                "行者招架减CD流",
                "Parry Tank CDR",
                "发挥能手之爪全伤格挡与鱼竿抗性，走高容错半肉拉扯切后排。",
                "Build CDR and evasion around Adept's Talon omni-block for unkillable dueling.",
                ["全伤格挡", "半肉续航", "高容错"],
                ["Omni-Block", "Bruiser", "High Survival"],
                "稳健通关", "Safe Clear",
                ["kraken_shell", "clasureme_cloak", "tailwind", "admirals_cutlass"],
                [
                    _s("item_sange", "状态抗性起步", "Early durability"),
                    _s("item_vanguard", "前期物理格挡", "Wave tanking"),
                    _s("item_talisman_of_evasion", "闪避过渡件", "Dodge setup"),
                ],
                [
                    _a("item_dc_spell_prism", "高频招架切刀", "Frequent parry CD"),
                    _a("item_watchers_gaze", "石化自保反打", "AoE petrify peel"),
                    _a("item_slippers_of_the_abyss", "高移速灵活拉扯", "Kite mobility"),
                ],
                [
                    _s("item_octarine_core", "无限招架循环", "Perma-parry uptime"),
                    _s("item_ultimate_scepter", "切姿态零代价", "Core Aghs flow"),
                    _s("item_aghanims_shard", "爆发控场补强", "Value shard"),
                    _s("item_ristuls_devotion", "团队光环坦度", "Late survivability"),
                    _s("item_wind_waker", "脱战保命吹风", "Emergency save"),
                ],
                [
                    ("adepts_talon", "kraken_shell", "招架格挡配鱼竿肉度拉满", "Omni-parry stacks Kraken block"),
                    ("clasureme_cloak", "tailwind", "魔抗披风配顺风高移速", "Magic resist + fast kite"),
                ],
            ),
        ],
        "hints": [
            _hint("adepts_talon", "parry_tank_cdr", "能手之爪全伤格挡超稳，补法术棱镜+鱼竿近乎不死。", "Adept's Talon omni-block pairs insanely with Spell Prism.", ["item_dc_spell_prism", "item_dc_paladin_sword"], ["item_octarine_core", "item_ultimate_scepter"]),
            _hint("resonant_uchigatana", "katana_crit_cleave", "共鸣打刀直走暴击分裂流，狂战斧+大炮刀刀入肉。", "Rush Battle Fury & Daedalus to abuse Katana echoes.", ["item_dc_penta_edged_sword", "item_dc_vindicators_axe"], ["item_greater_crit", "item_satanic"]),
            _hint("blade_dance", "katana_crit_cleave", "尤涅若太刀大幅抬高暴击上限，优先正义之斧与五锋剑。", "Maximize crit scaling with Vindicator's Axe & Daedalus.", ["item_dc_vindicators_axe", "item_dc_penta_edged_sword"], ["item_greater_crit", "item_butterfly"]),
            _hint("jaw_of_the_vile", "sai_lightning_proc", "邪恶之颚配合双钗超高攻速，转雷锤+银月融化 Boss。", "Run Sai Lightning Proc with Mjollnir & Moon Shard.", ["item_dc_elven_tunic", "item_dc_princes_knife"], ["item_mjollnir", "item_moon_shard"]),
        ],
    },
    "kunkka": {
        "routes": [
            _route(
                "tidebringer_crit_cleave",
                "水刀一击清屏流",
                "Tidebringer Crit",
                "铁帆弯刀配狂战斧和大炮，一记水刀溅射清空整片怪潮。",
                "Turn Tidebringer into massive screen-wide cleaves with Claddish Cutlass & Daedalus.",
                ["一刀清屏", "暴击溅射", "高难主推"],
                ["One-Shot Cleave", "Crit Splash", "Meta Pick"],
                "难5+ 主推", "N5+ pick",
                ["claddish_cutlass", "captains_wheel", "trample_hooves", "bristleback"],
                [
                    _s("item_bfury", "强化水刀溅射", "Stacked cleave farm"),
                    _s("item_lesser_crit", "水刀暴击起步", "Early crit spike"),
                    _s("item_phase_boots", "追刀调整角度", "Positioning boots"),
                ],
                [
                    _a("item_dc_penta_edged_sword", "超长水刀射程", "Melee range spike"),
                    _a("item_dc_havoc_hammer", "力量爆发击退", "STR slam nuke"),
                    _a("item_dc_paladin_sword", "溅射高额续航", "Lifesteal sustain"),
                ],
                [
                    _s("item_greater_crit", "一刀百万核心", "Core cleave crit"),
                    _s("item_harpoon", "拉怪调整刀角", "Pull into cleave"),
                    _s("item_assault", "减甲放大溅射", "Armor shred aura"),
                    _s("item_black_king_bar", "防打断稳挥刀", "Safe swing window"),
                    _s("item_satanic", "残血一刀回满", "Instant full heal"),
                    _s("item_skadi", "肉度减速兼顾", "Boss slow & HP"),
                ],
                [
                    ("claddish_cutlass", "captains_wheel", "船长专属双件水刀威力翻倍", "Signature pair boosts cleave waves"),
                    ("bristleback", "trample_hooves", "刺背坦度配踏爪前排挥刀", "Frontline survivability + chase"),
                ],
            ),
            _route(
                "fleet_boat_caster",
                "幽灵船潮汐法爆流",
                "Ghost Fleet Caster",
                "拿到小船后，洪流会带出小型幽灵船。瞄准怪群的行进路线，让水柱和船一起命中。",
                "Tiny Boat sends a miniature Ghostship to each Torrent. Lead the pack so both hit together.",
                ["洪流联动", "团队减伤", "高容错"],
                ["Torrent Combo", "Team Rum", "Forgiving"],
                "稳健通关", "Safe Clear",
                ["tiny_boat", "sea_legs", "veil_of_avernus", "counter_helix"],
                [
                    _s("item_arcane_boots", "前期放波蓝量", "Mana sustain"),
                    _s("item_kaya", "强化水船伤害", "Spell amp opener"),
                    _s("item_vanguard", "搭配朗姆酒肉度", "Rum mitigation base"),
                ],
                [
                    _a("item_dc_spell_prism", "缩短洪流与船的冷却", "CDR spell storm"),
                    _a("item_dc_timeless_relic", "控制时长+法强", "Stun & spell amp"),
                    _a("item_dc_giants_ring", "贴脸力量烫伤", "STR burn aura"),
                ],
                [
                    _s("item_ultimate_scepter", "留意幽灵船炮击词缀", "Look for Ghostship cannon upgrades"),
                    _s("item_octarine_core", "提高幽灵船施放频率", "Max ship uptime"),
                    _s("item_shivas_guard", "高甲减速聚怪", "Armor + AoE slow"),
                    _s("item_overwhelming_blink", "跳水船开团", "Explosive engage"),
                    _s("item_aghanims_shard", "巨浪推怪控场", "Tidal Wave value"),
                ],
                [
                    ("tiny_boat", "sea_legs", "小船配深海之足无缝幽灵船", "Tiny Boat loops Rum + stuns"),
                    ("veil_of_avernus", "counter_helix", "朗姆酒配面纱反螺旋硬抗", "Triple mitigation frontline"),
                ],
            ),
            _route(
                "mine_rum_bruiser",
                "爆炸靴朗姆铁桶流",
                "Mine Rum Bruiser",
                "用朗姆酒延时减伤硬吃伤害，配合 X 标记与爆炸靴贴脸引爆怪堆。",
                "Abuse Rum delay tanking to drop Proximity Mines and cleave right inside packs.",
                ["铁桶前排", "爆炸AOE", "趣味高伤"],
                ["Delay Tank", "Mine AoE", "Fun Bruiser"],
                "高难推荐", "High Diff",
                ["proximity_mine", "kraken_shell", "eldwurms_heart", "old_pebble"],
                [
                    _s("item_blink", "跳脸引爆先手", "Core blink setup"),
                    _s("item_armlet", "朗姆酒高甲配合", "High-armor tanking"),
                    _s("item_sange", "状态抗性过渡", "Status resist"),
                ],
                [
                    _a("item_dc_minotaur_horn", "关键魔免消伤", "Safe mine drop"),
                    _a("item_dc_vermillion_robe", "低血爆发反杀", "Low-HP nuke spike"),
                    _a("item_dc_apex", "终极力量撑血", "Massive late STR"),
                ],
                [
                    _s("item_overwhelming_blink", "跳踩连环爆炸", "STR blink slam"),
                    _s("item_shivas_guard", "护甲减速黏住", "Trap mobs on mines"),
                    _s("item_ristuls_devotion", "团队减伤光环", "Squad durability"),
                    _s("item_wind_waker", "危急吹风避伤", "Avoid delayed dmg"),
                    _s("item_berserkers_sabatons", "高攻速贴脸打", "Close-range tempo"),
                ],
                [
                    ("proximity_mine", "kraken_shell", "鱼竿格挡配合爆炸靴贴脸炸", "Kraken lets Kunkka hug mine packs"),
                    ("eldwurms_heart", "old_pebble", "龙心叠伤配老石头打断", "Eldwurm's Heart + stun lock"),
                ],
            ),
        ],
        "hints": [
            _hint("claddish_cutlass", "tidebringer_crit_cleave", "铁帆弯刀直接走水刀暴击流，狂战斧+大炮一刀清波。", "Claddish Cutlass spikes Tidebringer; rush BFury & Daedalus.", ["item_dc_penta_edged_sword", "item_dc_paladin_sword"], ["item_bfury", "item_greater_crit"]),
            _hint("tiny_boat", "fleet_boat_caster", "小船让洪流额外派出小型幽灵船。优先法术棱镜，神杖可留意额外舰船和炮击词缀。", "Tiny Boat adds a miniature Ghostship to Torrent. Try Spell Prism and look for extra ships or cannon volleys in Scepter upgrades.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_ultimate_scepter", "item_octarine_core"]),
            _hint("bristleback", "tidebringer_crit_cleave", "T0 刺背背甲搭朗姆酒减伤，前排又肉又能挥水刀。", "T0 Bristleback + Rum makes Kunkka an unkillable cleaver.", ["item_dc_havoc_hammer", "item_dc_paladin_sword"], ["item_assault", "item_satanic"]),
            _hint("proximity_mine", "mine_rum_bruiser", "爆炸靴配合盛势闪光跳入人群，一轮爆发清场。", "Blink into waves with Proximity Mines and Shiva's Guard.", ["item_dc_minotaur_horn", "item_dc_giants_ring"], ["item_overwhelming_blink", "item_shivas_guard"]),
        ],
    },
    "largo": {
        "routes": [
            _route(
                "frog_encore_aura",
                "蛙鸣协奏奶坦流",
                "Amphibian Encore Aura",
                "版本 S/A 级辅助核心！用绝唱乐谱与跺脚节拍器放大团队回血、攻速与减伤。",
                "Meta S/A support using Swan Song Score and Metronome to turbocharge the squad.",
                ["版本辅助", "团队光环", "难5+ 主推"],
                ["Meta Support", "Team Aura", "N5+ Pick"],
                "难5+ 主推", "N5+ pick",
                ["swan_song_score", "stomping_metronome", "tether", "shadow_wave"],
                [
                    _s("item_arcane_boots", "团队蓝量起步", "Early mana aura"),
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_buckler", "前期护甲光环", "Armor aura opener"),
                ],
                [
                    _a("item_wand_of_the_brine", "气泡驱散双保", "Bubble save + heal"),
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Squad magic shield"),
                    _a("item_dc_paladin_sword", "全治疗量质变", "Core heal amp"),
                ],
                [
                    _s("item_guardian_greaves", "全队抬血驱散", "Core team heal"),
                    _s("item_dc_boots_of_bearing", "移速攻速双光环", "Mobility aura boots"),
                    _s("item_ristuls_devotion", "顶级团队坦度", "Best raid aura"),
                    _s("item_assault", "护甲攻速光环", "Armor + IAS aura"),
                    _s("item_caduceus", "光环疗效翻倍", "Aura amplifier"),
                    _s("item_ultimate_scepter", "神杖乐章质变", "Core Aghs upgrade"),
                ],
                [
                    ("tether", "shadow_wave", "连线配暗影波全队血条不掉", "Tether + Shadow Wave endless sustain"),
                    ("swan_song_score", "stomping_metronome", "双专属强化演奏范围与威力", "Signature score + metronome core"),
                ],
            ),
            _route(
                "belly_gulp_brawler",
                "无底食道践踏流",
                "Gullet Stomp Bruiser",
                "借助无底食道与蛙仔脚蹼叠高力量肉度，靠浩劫巨锤和爆炸靴贴脸输出。",
                "Stack massive HP with Bottomless Gullet and stomps while exploding packs up close.",
                ["力量肉核", "爆炸清波", "高容错"],
                ["STR Bruiser", "Blast Clear", "Forgiving"],
                "高难推荐", "High Diff",
                ["bottomless_gullet", "frogling_flippers", "proximity_mine", "counter_helix"],
                [
                    _s("item_sange", "撑血抗控过渡", "Early tank base"),
                    _s("item_kaya", "法术伤害起步", "Early stomp amp"),
                    _s("item_voodoo_mask", "法术吸血续航", "Spell lifesteal"),
                ],
                [
                    _a("item_dc_giants_ring", "力量烫伤光环", "STR burn ring"),
                    _a("item_dc_havoc_hammer", "力量震荡击退", "STR knockback nuke"),
                    _a("item_dc_apex", "终极力量撑血", "Peak late STR"),
                ],
                [
                    _s("item_shivas_guard", "高护甲+减速", "Armor + AoE slow"),
                    _s("item_bloodstone", "贴脸法术吸血", "Core wave tank"),
                    _s("item_kaya_and_sange", "法强+状态抗性", "Tanky stomp DPS"),
                    _s("item_black_king_bar", "防控制站前排", "Uninterrupted stomp"),
                    _s("item_aghanims_shard", "性价比补强", "High-value shard"),
                ],
                [
                    ("bottomless_gullet", "frogling_flippers", "双专属肉度机动齐飞", "Signature gulp & stomp duo"),
                    ("proximity_mine", "counter_helix", "踩进怪堆触发爆炸与反螺旋", "Stomp packs into mines + spin"),
                ],
            ),
            _route(
                "khanda_tempo_caster",
                "绝刃节奏法爆流",
                "Khanda Beat Caster",
                "用绝刃、法术棱镜与天裔之杖将朗戈的短 CD 控制化作高频爆发。",
                "Turn Largo's rapid spell cadence into Khanda-procced bursts with Arcane Bolt.",
                ["法系爆发", "减CD循环", "控制连发"],
                ["Spell Burst", "CDR Loop", "CC Chain"],
                "趣味高伤", "High Burst",
                ["arcane_bolt", "gorgons_gem", "purification", "veil_of_avernus"],
                [
                    _s("item_phylactery", "绝刃前置消耗", "Builds into Khanda"),
                    _s("item_aether_lens", "安全演奏距离", "Safe cast range"),
                    _s("item_void_stone", "回蓝不停唱", "Mana regen"),
                ],
                [
                    _a("item_dc_khanda", "短CD触发核爆", "Rapid Khanda procs"),
                    _a("item_dc_spell_prism", "高频演奏循环", "Max spell CDR"),
                    _a("item_dc_timeless_relic", "控场延长+法强", "Debuff & amp boost"),
                ],
                [
                    _s("item_octarine_core", "极致减CD", "Max beat uptime"),
                    _s("item_wind_waker", "拉扯保命吹风", "Clutch save"),
                    _s("item_shivas_guard", "减疗补甲输出", "Armor + AoE burst"),
                    _s("item_starforge", "大后期终极件", "Ultra-late scaling"),
                ],
                [
                    ("arcane_bolt", "gorgons_gem", "石化锁怪吃满高频天裔", "Petrify locks packs for bolts"),
                    ("purification", "veil_of_avernus", "圆环护盾配面纱高容错", "Purification + Veil defense"),
                ],
            ),
        ],
        "hints": [
            _hint("tether", "frog_encore_aura", "朗戈是全游最佳搭子！Tether + 卫士胫甲直接保送难 5。", "Largo is the #1 squad multiplier; pair Tether with Greaves.", ["item_wand_of_the_brine", "item_dc_paladin_sword"], ["item_guardian_greaves", "item_ristuls_devotion"]),
            _hint("swan_song_score", "frog_encore_aura", "绝唱乐谱拉满全队上限，优先出光环四件套。", "Stack full team auras around Swan Song Score.", ["item_dc_arcanists_armor", "item_dc_paladin_sword"], ["item_dc_boots_of_bearing", "item_assault"]),
            _hint("bottomless_gullet", "belly_gulp_brawler", "无底食道走力量践踏流，巨人之戒+血精石又肉又痛。", "Scale Gullet HP into Giant's Ring & Bloodstone.", ["item_dc_giants_ring", "item_dc_havoc_hammer"], ["item_bloodstone", "item_shivas_guard"]),
            _hint("arcane_bolt", "khanda_tempo_caster", "天裔之杖走绝刃法爆流，补法术棱镜无限连弹。", "Rush Spell Prism & Khanda for rapid bolt bursts.", ["item_dc_khanda", "item_dc_spell_prism"], ["item_octarine_core", "item_shivas_guard"]),
        ],
    },
    "legion_commander": {
        "routes": [
            _route(
                "duel_crit_carry",
                "决斗暴击战神流",
                "Duel Crit Carry",
                "S 级常青树！依托石堂城护手、大炮与正义之斧叠加攻击力秒杀 Boss。",
                "S-tier carry scaling Duel damage with Stonehall Gauntlet, Daedalus, and Axe.",
                ["S级核心", "秒杀Boss", "高难主推"],
                ["S-Tier Carry", "Boss Killer", "Meta Pick"],
                "难5+ 主推", "N5+ pick",
                ["stonehall_gauntlet", "dark_rift_scythe", "pyrebrand", "jaw_of_the_vile"],
                [
                    _s("item_bfury", "清波刷攻起步", "Fast wave farm"),
                    _s("item_lesser_crit", "暴击前置件", "Early Duel crit"),
                    _s("item_blink", "跳决斗先手", "Core Duel blink"),
                ],
                [
                    _a("item_dc_vindicators_axe", "决斗狂战攻速", "Active IAS burst"),
                    _a("item_dc_paladin_sword", "强化勇气吸血", "Core MoC lifesteal"),
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee reach + maim"),
                ],
                [
                    _s("item_greater_crit", "决斗暴击秒人", "Core Duel crit"),
                    _s("item_assault", "降甲攻速光环", "Armor shred aura"),
                    _s("item_overwhelming_blink", "跳决斗炸人群", "Explosive engage"),
                    _s("item_black_king_bar", "无干扰单挑Boss", "Safe Duel window"),
                    _s("item_satanic", "残血一口吸满", "Full lifesteal reset"),
                    _s("item_harpoon", "粘住高移速精英", "Pull & slow chase"),
                ],
                [
                    ("stonehall_gauntlet", "dark_rift_scythe", "石堂城叠攻配收割镰刀滚雪球", "Stonehall snowballs into Scythe"),
                    ("pyrebrand", "jaw_of_the_vile", "灼烧破甲叠满 Boss 易伤", "Burn + armor shred boss melt"),
                ],
            ),
            _route(
                "warhorn_bristle_tank",
                "军团战号反伤坦流",
                "Warhorn Thorns Tank",
                "指挥官战号+刺背背甲+暗影波，前排强攻驱散保人兼反伤清波。",
                "Team-anchor frontline stacking Warhorn, Bristleback, and Shadow Wave heals.",
                ["前排坦克", "驱散保队", "高容错"],
                ["Frontline", "Dispel Save", "Forgiving"],
                "稳健通关", "Safe Clear",
                ["bristleback", "commanders_warhorn", "shadow_wave", "bronze_legion_emblem"],
                [
                    _s("item_sange", "状态抗性起步", "Status resist base"),
                    _s("item_vanguard", "前期抗波格挡", "Wave block opener"),
                    _s("item_power_treads", "力量切换撑血", "STR durability"),
                ],
                [
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Squad magic shield"),
                    _a("item_dc_giants_ring", "贴脸烫伤清怪", "STR burn aura"),
                    _a("item_dc_minotaur_horn", "免费魔免抗伤", "Free debuff immunity"),
                ],
                [
                    _s("item_sange_and_yasha", "移速肉度抗控", "Balanced tank"),
                    _s("item_ristuls_devotion", "高难光环坦度", "Raid durability aura"),
                    _s("item_assault", "护甲团队增益", "Squad armor aura"),
                    _s("item_ultimate_scepter", "减CD强化决斗", "Aghs Duel uptime"),
                    _s("item_aghanims_shard", "魔晶强攻魔免", "Key shard dispel"),
                ],
                [
                    ("bristleback", "shadow_wave", "T0刺背搭祭披站撸整波", "T0 Bristle + Wave endless front"),
                    ("commanders_warhorn", "bronze_legion_emblem", "双专属强化全队战意", "Dual legion aura boost"),
                ],
            ),
            _route(
                "overwhelming_odds_spin",
                "箭雨旋风清波流",
                "Odds Helix Clear",
                "利用踏之爪、反螺旋与盛势闪光高频触发压倒性优势，清怪速度极快。",
                "Jump into massive waves triggering Odds, Counter Helix, and Trample resets.",
                ["AOE清波", "高移速", "趣味爽玩"],
                ["AoE Clear", "High Speed", "Fun Wave Wipe"],
                "高难推荐", "High Diff",
                ["trample_hooves", "counter_helix", "veil_of_avernus", "purification"],
                [
                    _s("item_blink", "跳人群放箭雨", "Blink pack opener"),
                    _s("item_armlet", "高甲高攻抗伤", "Early armor spike"),
                    _s("item_bracer", "便宜力量撑血", "Early STR bulk"),
                ],
                [
                    _a("item_dc_spell_prism", "高频强攻+箭雨", "Lower Q/W CD"),
                    _a("item_dc_havoc_hammer", "力量击退爆发", "STR AoE nuke"),
                    _a("item_dc_elven_tunic", "闪避攻速拉满", "IAS + dodge"),
                ],
                [
                    _s("item_overwhelming_blink", "跳人群炸全屏", "STR blink nuke"),
                    _s("item_berserkers_sabatons", "极致冲锋速度", "Fast wave chasing"),
                    _s("item_butterfly", "高闪避抗普攻", "Dodge + IAS"),
                    _s("item_satanic", "关键残血回满", "Clutch full heal"),
                    _s("item_assault", "补足护甲减甲", "Armor shred"),
                ],
                [
                    ("trample_hooves", "counter_helix", "踩踏冲阵触发连环反螺旋", "Trample packs feed Helix spins"),
                    ("veil_of_avernus", "purification", "面纱减伤搭圆环群体抬血", "Veil + Purification frontline"),
                ],
            ),
        ],
        "hints": [
            _hint("stonehall_gauntlet", "duel_crit_carry", "石堂城护手越打越猛，早出大炮与正义之斧滚起决斗雪球。", "Snowball Stonehall stacks into Daedalus & Vindicator's Axe.", ["item_dc_vindicators_axe", "item_dc_paladin_sword"], ["item_greater_crit", "item_overwhelming_blink"]),
            _hint("bristleback", "warhorn_bristle_tank", "T0 刺背背甲直接化身不死反伤前排，配骑士剑续航拉满。", "T0 Bristleback + Paladin Sword anchors N5+ waves.", ["item_dc_paladin_sword", "item_dc_arcanists_armor"], ["item_assault", "item_ristuls_devotion"]),
            _hint("shadow_wave", "warhorn_bristle_tank", "暗影波+强攻驱散极度契合，补秘术师铠甲保护全队。", "Combine Shadow Wave with Press the Attack to carry team HP.", ["item_dc_arcanists_armor", "item_dc_paladin_sword"], ["item_ristuls_devotion", "item_assault"]),
            _hint("dark_rift_scythe", "duel_crit_carry", "镰刀斩杀配合决斗超高爆伤，后期补魔晶+强袭秒 Boss。", "Pair Scythe execute with Duel crits and Assault shred.", ["item_dc_vindicators_axe", "item_dc_penta_edged_sword"], ["item_greater_crit", "item_assault"]),
        ],
    },
    "lina": {
        "routes": [
            _route(
                "fiery_soul_machinegun",
                "炽魂暴击机枪流",
                "Fiery Soul Machinegun",
                "叠满炽魂攻速配侧翼机枪、龙心与大炮，远程平A兼顾法爆清场。",
                "Abuse maxed Fiery Soul IAS with Side Gunner, Eldwurm's Heart, and Daedalus.",
                ["攻速机枪", "物理主C", "高难主推"],
                ["IAS Machinegun", "Phys Carry", "Meta Pick"],
                "难5+ 主推", "N5+ pick",
                ["side_gunner", "eldwurms_heart", "splintered_bolt", "brightest_core"],
                [
                    _s("item_dragon_lance", "安全输出射程", "Safe range opener"),
                    _s("item_maelstrom", "加速清波过渡", "Wave clear proc"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit base"),
                ],
                [
                    _a("item_dc_ballista", "射程质变+击退", "Range + knockback"),
                    _a("item_dc_vindicators_axe", "狂战攻速爆发", "Active IAS spike"),
                    _a("item_dc_apex", "终极全属性", "Peak late stats"),
                ],
                [
                    _s("item_greater_crit", "机枪暴击核心", "Core carry crit"),
                    _s("item_mjollnir", "高频闪电清屏", "Chain proc storm"),
                    _s("item_satanic", "站桩吸血保底", "Instant full heal"),
                    _s("item_hurricane_pike", "推开突脸怪", "Self-peel range"),
                    _s("item_butterfly", "敏捷闪避攻速", "IAS + dodge"),
                    _s("item_devastator", "破魔抗双修神器", "Magic-phys shred"),
                ],
                [
                    ("side_gunner", "eldwurms_heart", "侧翼机枪吃满炽魂与龙心", "Side Gunner scales Fiery Soul & Heart"),
                    ("splintered_bolt", "brightest_core", "碎裂之矢配最亮核心全屏扫射", "Splinter procs amplify Brightest Core"),
                ],
            ),
            _route(
                "laguna_spell_storm",
                "神灭天裔法爆流",
                "Laguna Spell Storm",
                "依托天裔之杖、隐燃之魂与绝刃，靠超短 CD 法术和基恩信标烧穿全场。",
                "Maximize Laguna Blade & Dragon Slave spam with Spell Prism, Khanda, and Turrets.",
                ["法系爆发", "减CD循环", "信标清场"],
                ["Spell Burst", "CDR Loop", "Turret Clear"],
                "高难推荐", "High Diff",
                ["deploy_turrets", "arcane_bolt", "smoldering_soul", "overload"],
                [
                    _s("item_kaya", "法强与节能", "Spell amp opener"),
                    _s("item_phylactery", "绝刃前置增伤", "Builds into Khanda"),
                    _s("item_voodoo_mask", "法术吸血续航", "Spell lifesteal"),
                ],
                [
                    _a("item_dc_spell_prism", "无缝龙破斩神灭", "Core spell CDR"),
                    _a("item_dc_khanda", "神灭斩额外核爆", "Laguna Khanda nuke"),
                    _a("item_dc_timeless_relic", "法强+眩晕延长", "LSA stun + amp"),
                ],
                [
                    _s("item_octarine_core", "无限法术轰炸", "Max nuke uptime"),
                    _s("item_crellas_crozier", "法伤极致放大", "Core spell amp"),
                    _s("item_bloodstone", "站场法术吸血", "Wave sustain"),
                    _s("item_yasha_and_kaya", "移速法强兼顾", "Tempo caster"),
                    _s("item_ultimate_scepter", "留意焰衣强化", "Look for Flame Cloak upgrades"),
                ],
                [
                    ("deploy_turrets", "arcane_bolt", "信标炮台配高频天裔刷满炽魂", "Turrets + bolts keep Fiery Soul maxed"),
                    ("smoldering_soul", "overload", "隐燃灼烧叠加闪电链清波", "Burn stacks trigger Overload arcs"),
                ],
            ),
            _route(
                "dragon_wing_kite",
                "龙翼雷手风筝流",
                "Dragon Lightning Kite",
                "龙翼配奥林匹斯护手与霜燃颅骨，拉满移速减速风筝所有高难怪。",
                "Kite endlessly with Dancing Dragon, Lightning Hands, and Frostbite Skull.",
                ["高速风筝", "冰雷特效", "稳健通关"],
                ["High Kite", "Frost-Zap", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["dancing_dragon", "lightning_hands", "frostbite_skull", "gorgons_gem"],
                [
                    _s("item_aether_lens", "安全输出距离", "Range buffer"),
                    _s("item_force_staff", "推推保命风筝", "Kite tool"),
                    _s("item_rod_of_atos", "缚灵索前置", "Root setup"),
                ],
                [
                    _a("item_dc_force_boots", "解控高速风筝", "Dispel reposition"),
                    _a("item_dc_telescope", "施法射程光环", "Extended range"),
                    _a("item_wand_of_the_brine", "气泡驱散保命", "Bubble save"),
                ],
                [
                    _s("item_gungir", "大范围缚灵", "AoE root"),
                    _s("item_hydras_breath", "毒伤减速溅射", "Poison splash"),
                    _s("item_wind_waker", "危急吹风拉扯", "Clutch save"),
                    _s("item_black_king_bar", "确保安全输出", "Safe window"),
                    _s("item_starforge", "后期全能升阶", "Late scaling"),
                ],
                [
                    ("dancing_dragon", "lightning_hands", "龙翼移速配合雷电护手扫怪", "Agile kiting with chain bolts"),
                    ("frostbite_skull", "gorgons_gem", "冰冻配石化双控制防近身", "Anti-dive CC layering"),
                ],
            ),
        ],
        "hints": [
            _hint("deploy_turrets", "laguna_spell_storm", "T0 基恩信标让火女清波如割草，补法术棱镜加速铺台。", "T0 Beacons melt waves; rush Spell Prism & Octarine.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_octarine_core", "item_crellas_crozier"]),
            _hint("side_gunner", "fiery_soul_machinegun", "侧翼机枪完美吃炽魂超高攻速，直奔弩炮与大炮！", "Side Gunner loves Fiery Soul; grab Ballista & Daedalus.", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_greater_crit", "item_mjollnir"]),
            _hint("eldwurms_heart", "fiery_soul_machinegun", "斯莱瑞克之心大幅抬高火女上限，走机枪物理流最稳。", "Build Mjollnir & Satanic around Eldwurm's Heart DPS.", ["item_dc_ballista", "item_dc_apex"], ["item_mjollnir", "item_satanic"]),
            _hint("arcane_bolt", "laguna_spell_storm", "天裔之杖定时向最近的敌人发射奥术箭。走绝刃法爆流时，可留意神杖的焰衣法术增强词缀。", "Arcane Bolt fires at the nearest enemy. Try Khanda and look for the Flame Cloak spell amplification upgrade.", ["item_dc_khanda", "item_dc_spell_prism"], ["item_ultimate_scepter", "item_crellas_crozier"]),
        ],
    },
    "marci": {
        "routes": [
            _route(
                "unleash_crit_fury",
                "怒拳暴击秒Boss流",
                "Unleash Crit Fury",
                "53.9% 高分段胜率王者！以大炮、雷锤配怒拳风暴瞬间融化一切 Boss。",
                "53.9% high-rank queen! Pair Unleash flurries with Daedalus, Mjollnir, and lifesteal.",
                ["高胜率王者", "怒拳爆发", "难5+ 主推"],
                ["Top WR Queen", "Unleash Burst", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["tempest_wraps", "porters_gauntlets", "dark_rift_scythe", "kazurai_katana"],
                [
                    _s("item_maelstrom", "怒拳闪电起手", "Early flurry proc"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit spike"),
                    _s("item_lifesteal", "基础站撸吸血", "Early sustain"),
                ],
                [
                    _a("item_dc_vindicators_axe", "极致怒拳攻速", "Active IAS burst"),
                    _a("item_dc_paladin_sword", "边打边奶核心", "Core Sidekick heal"),
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee reach + maim"),
                ],
                [
                    _s("item_greater_crit", "一拳暴击融化", "Core flurry crits"),
                    _s("item_mjollnir", "高频连环闪电", "Proc storm core"),
                    _s("item_satanic", "怒拳瞬回满血", "Instant full heal"),
                    _s("item_butterfly", "全能闪避攻速", "Evasion + IAS"),
                    _s("item_black_king_bar", "确保打完怒拳", "Safe Unleash"),
                    _s("item_harpoon", "粘住高移速目标", "Gap close + slow"),
                ],
                [
                    ("tempest_wraps", "porters_gauntlets", "双专属让怒拳连击与眩晕爆表", "Signature wraps + gauntlets combo"),
                    ("dark_rift_scythe", "kazurai_katana", "镰刀斩杀叠加太刀流血", "Scythe + Katana melt bosses"),
                ],
            ),
            _route(
                "sidekick_escort_support",
                "护卫连线奶坦流",
                "Sidekick Escort Tank",
                "依托皇家护卫肩带、基本法则之线与魔霭面纱，给全队挂满吸血与护甲。",
                "Empower carries with Royal Escort Sash, Tether, and frontline aura bulk.",
                ["全队增益", "连线吸血", "稳健通关"],
                ["Squad Buff", "Tether Heal", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["royal_escort_sash", "tether", "veil_of_avernus", "counter_helix"],
                [
                    _s("item_sange", "状态抗性起步", "Status resist base"),
                    _s("item_power_treads", "平滑属性攻速", "Balanced treads"),
                    _s("item_orb_of_frost", "粘人减速过渡", "Early chase"),
                ],
                [
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Squad magic shield"),
                    _a("item_dc_paladin_sword", "全队吸血翻倍", "Boosts Sidekick heal"),
                    _a("item_dc_minotaur_horn", "免费魔免抗伤", "Free debuff immunity"),
                ],
                [
                    _s("item_sange_and_yasha", "移速状态抗性", "Status resist core"),
                    _s("item_ristuls_devotion", "高难团队光环", "Best raid aura"),
                    _s("item_ultimate_scepter", "怒拳沉默脉冲", "Aghs silence aura"),
                    _s("item_aghanims_shard", "弹跳护卫增益", "Value shard"),
                    _s("item_wind_waker", "保命救人吹风", "Clutch save"),
                ],
                [
                    ("royal_escort_sash", "tether", "护卫肩带配连线让大哥不死", "Escort + Tether keep carries full HP"),
                    ("veil_of_avernus", "counter_helix", "面纱减伤贴脸触发反螺旋", "Veil buffer powers Helix tanking"),
                ],
            ),
            _route(
                "springstep_dive_cdr",
                "弹跳飞踢控场流",
                "Springstep Dive CDR",
                "弹跳之靴配邪恶之颚与法术棱镜，全场飞踢晕眩打断所有精英技能。",
                "Abuse Springstep Boots and Spell Prism for nonstop Dispose/Rebound lockdowns.",
                ["高机动", "高频控场", "破防切入"],
                ["High Mobility", "Stun Loop", "Shred Dive"],
                "高难推荐", "High Diff",
                ["springstep_boots", "jaw_of_the_vile", "tailwind", "old_pebble"],
                [
                    _s("item_blink", "跳踢灵活切入", "Core engage blink"),
                    _s("item_yasha", "移速平滑追击", "Fast pace"),
                    _s("item_voodoo_mask", "补足技能续航", "Light sustain"),
                ],
                [
                    _a("item_dc_spell_prism", "无限飞踢背摔", "Max Rebound CDR"),
                    _a("item_dc_princes_knife", "变羊打断精英", "Extra hex lock"),
                    _a("item_slippers_of_the_abyss", "极速穿梭战场", "Speed spike"),
                ],
                [
                    _s("item_octarine_core", "技能零空窗", "Nonstop dive cycle"),
                    _s("item_overwhelming_blink", "跳入砸地减速", "STR blink slam"),
                    _s("item_berserkers_sabatons", "极致追击移速", "Chase boot core"),
                    _s("item_moon_shard", "怒拳补满攻速", "Max flurry speed"),
                    _s("item_black_king_bar", "冲阵防集火", "Safe diving"),
                ],
                [
                    ("springstep_boots", "tailwind", "弹跳配顺风全场飞踢控场", "Endless aerial stuns & kiting"),
                    ("jaw_of_the_vile", "old_pebble", "邪恶之颚破防配石头控杀", "Shred + stun burst"),
                ],
            ),
        ],
        "hints": [
            _hint("tempest_wraps", "unleash_crit_fury", "风暴束衣拉满怒拳上限，直奔正义之斧+大炮秒 Boss。", "Tempest Wraps skyrocket Unleash DPS; grab Daedalus & Axe.", ["item_dc_vindicators_axe", "item_dc_paladin_sword"], ["item_greater_crit", "item_mjollnir"]),
            _hint("porters_gauntlets", "unleash_crit_fury", "搬运工护手配撒旦和雷锤，玛西高难乱杀。", "Pair Porter's Gauntlets with Mjollnir & Satanic.", ["item_dc_paladin_sword", "item_dc_penta_edged_sword"], ["item_mjollnir", "item_satanic"]),
            _hint("tether", "sidekick_escort_support", "Tether 完美放大护卫吸血，直接走奶坦辅助保送难 5。", "Tether + Sidekick creates unstoppable squad lifesteal.", ["item_dc_paladin_sword", "item_dc_arcanists_armor"], ["item_ristuls_devotion", "item_ultimate_scepter"]),
            _hint("springstep_boots", "springstep_dive_cdr", "弹跳之靴转减 CD 飞踢流，配法术棱镜无限控怪。", "Build Spell Prism & Octarine around Springstep Boots.", ["item_dc_spell_prism", "item_dc_princes_knife"], ["item_octarine_core", "item_overwhelming_blink"]),
        ],
    },
    "mars": {
        "routes": [
            _route(
                "rebuke_boomstick_arena",
                "角斗猎枪反击流",
                "Colosseum Rebuke Tank",
                "利用大角斗场、全面谴戒与刺背背甲，盾击推怪兼高额反伤清场。",
                "Dominate arenas with Colosseum, Total Rebuke, and Bristleback thorns.",
                ["盾击爆发", "前排反伤", "难5+ 主推"],
                ["Rebuke Slam", "Thorns Tank", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["total_rebuke", "colosseum", "bristleback", "veil_of_avernus"],
                [
                    _s("item_vanguard", "前期护盾抗压", "Early wave block"),
                    _s("item_blink", "跳矛钉墙先手", "Core engage blink"),
                    _s("item_phase_boots", "调整盾击角度", "Rebuke positioning"),
                ],
                [
                    _a("item_dc_havoc_hammer", "力量爆发击退", "STR knockback nuke"),
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Magic barrier aura"),
                    _a("item_dc_paladin_sword", "前排吸血续航", "Sustain frontline"),
                ],
                [
                    _s("item_shivas_guard", "高护甲+减速", "Armor + AoE slow"),
                    _s("item_assault", "护甲光环核心", "Squad armor aura"),
                    _s("item_overwhelming_blink", "跳竞技场核爆", "Explosive engage"),
                    _s("item_black_king_bar", "站稳举盾抗伤", "Safe Bulwark front"),
                    _s("item_ristuls_devotion", "高难光环坦度", "Raid durability aura"),
                    _s("item_satanic", "盾击残血吸满", "Clutch Rebuke heal"),
                ],
                [
                    ("total_rebuke", "colosseum", "双专属强化角斗场内盾击爆发", "Arena boosts Rebuke slams"),
                    ("bristleback", "veil_of_avernus", "刺背背甲搭面纱正面侧面全肉", "360-degree mitigation engine"),
                ],
            ),
            _route(
                "boomstick_penta_dps",
                "猎枪五锋输出流",
                "Boomstick Penta DPS",
                "发挥猎枪与军团战旗增益，配五锋长剑、鱼叉与强袭把盾击打出暴击感。",
                "Turn God's Rebuke into heavy cleave bursts using Boomstick and Penta-Edged Sword.",
                ["物理输出", "范围盾击", "高难推荐"],
                ["Phys Burst", "AoE Rebuke", "High Diff"],
                "高难推荐", "High Diff",
                ["boomstick", "legion_standard", "dark_rift_scythe", "trample_hooves"],
                [
                    _s("item_sange", "撑血抗控过渡", "Status resist base"),
                    _s("item_armlet", "高攻高甲过渡", "Early Rebuke punch"),
                    _s("item_power_treads", "力量切换撑血", "STR treads"),
                ],
                [
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee reach + maim"),
                    _a("item_dc_apex", "终极力量翻倍", "Massive late STR"),
                    _a("item_treads_of_ermacor", "三修高面板", "High stat spike"),
                ],
                [
                    _s("item_harpoon", "拉怪接盾击", "Pull into Rebuke"),
                    _s("item_assault", "降甲放大盾击", "Armor shred aura"),
                    _s("item_sange_and_yasha", "移速状态抗性", "Chase & resist"),
                    _s("item_ultimate_scepter", "护盾分身推进", "Aghs phalanx push"),
                    _s("item_berserkers_sabatons", "高攻速近战砍", "Aggressive tempo"),
                ],
                [
                    ("boomstick", "legion_standard", "猎枪配战旗盾击伤害飙升", "Boomstick buffs + banner aura"),
                    ("dark_rift_scythe", "trample_hooves", "踏爪冲锋连环镰刀斩杀", "Trample chains scythe executes"),
                ],
            ),
            _route(
                "spear_shadow_control",
                "战矛暗影控场流",
                "Spear Wave Support",
                "利用法术棱镜与永恒遗物大幅缩短战矛和竞技场 CD，兼顾暗影波团奶。",
                "Lower Spear and Arena cooldowns via Spell Prism while sustaining with Shadow Wave.",
                ["团队控制", "奶坦辅助", "稳健通关"],
                ["Team Control", "Heal Tank", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["shadow_wave", "tether", "kraken_shell", "old_pebble"],
                [
                    _s("item_blink", "跳矛钉墙控怪", "Core spear setup"),
                    _s("item_buckler", "前期护甲光环", "Armor aura"),
                    _s("item_sange", "稳住前期坦度", "Early bulk"),
                ],
                [
                    _a("item_dc_spell_prism", "高频战矛+盾击", "Lower Q/W/R CD"),
                    _a("item_dc_timeless_relic", "晕眩时间延长", "Longer spear stun"),
                    _a("item_dc_giants_ring", "力量光环烫伤", "STR burn ring"),
                ],
                [
                    _s("item_shivas_guard", "群体减速保队", "AoE slow peel"),
                    _s("item_wind_waker", "危急吹风拉扯", "Clutch save tool"),
                    _s("item_ultimate_scepter", "神杖前排阵地", "Phalanx control"),
                    _s("item_aghanims_shard", "长矛穿刺多名队长", "Skewer multiple captains"),
                    _s("item_ristuls_devotion", "团队减伤光环", "Raid durability"),
                ],
                [
                    ("shadow_wave", "tether", "暗影波配连线稳保队友", "Wave + Tether team sustain"),
                    ("kraken_shell", "old_pebble", "鱼竿抗压配老石头打断", "Block + stun frontline"),
                ],
            ),
        ],
        "hints": [
            _hint("bristleback", "rebuke_boomstick_arena", "T0 刺背背甲+正面举盾=360° 不死战神！直奔骑士剑。", "T0 Bristleback + Bulwark = 360° unkillable tank.", ["item_dc_paladin_sword", "item_dc_arcanists_armor"], ["item_shivas_guard", "item_assault"]),
            _hint("total_rebuke", "rebuke_boomstick_arena", "全面谴戒让神之惩戒前后横扫。补浩劫巨锤，魔晶长矛可串起多名队长。", "Total Rebuke strikes both ways. Add Havoc Hammer and use Shard to skewer multiple captains.", ["item_dc_havoc_hammer", "item_dc_paladin_sword"], ["item_overwhelming_blink", "item_assault"]),
            _hint("boomstick", "boomstick_penta_dps", "拿到猎枪偏物理五锋剑出装，盾击打精英又痛又稳。", "Go Boomstick Penta DPS to make Rebuke shred packs.", ["item_dc_penta_edged_sword", "item_dc_apex"], ["item_harpoon", "item_assault"]),
            _hint("shadow_wave", "spear_shadow_control", "暗影波负责受击回复，法术棱镜缩短冷却。魔晶让长矛沿途留下减速火径。", "Rush Spell Prism & Shard to chain stuns and heals.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_shivas_guard", "item_ultimate_scepter"]),
        ],
    },
    "mirana": {
        "routes": [
            _route(
                "moon_glaive_starfall",
                "月刃星落清屏流",
                "Moon Glaive Starfall",
                "T0 银夜战刃配侧翼机枪、加特林核心，高攻速弹射融化高难全屏。",
                "T0 Moon Glaive paired with Side Gunner and Gatling Core clears entire waves.",
                ["全屏弹射", "清波神级", "难5+ 主推"],
                ["Bounce Clear", "Top DPS", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["moon_glaive", "side_gunner", "gatling_core", "eldwurms_heart"],
                [
                    _s("item_dragon_lance", "安全输出射程", "Safe range opener"),
                    _s("item_maelstrom", "弹射触发闪电", "Early wave clear"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit base"),
                ],
                [
                    _a("item_dc_ballista", "击退保命+射程", "Range + knockback"),
                    _a("item_dc_vindicators_axe", "狂战攻速爆发", "Active IAS spike"),
                    _a("item_dc_apex", "终极敏捷暴涨", "Peak late AGI"),
                ],
                [
                    _s("item_greater_crit", "弹射暴击清屏", "Core bounce crit"),
                    _s("item_mjollnir", "高攻速闪电链", "Chain proc storm"),
                    _s("item_satanic", "高弹射满血吸", "Instant full heal"),
                    _s("item_butterfly", "敏捷闪避攻速", "AGI evasion core"),
                    _s("item_hurricane_pike", "拉开身位拉扯", "Self-peel range"),
                    _s("item_hydras_breath", "毒伤范围溅射", "Poison splash"),
                ],
                [
                    ("moon_glaive", "side_gunner", "月刃弹射配侧翼机枪全屏轰", "Bounces and side gunner blanket waves"),
                    ("gatling_core", "eldwurms_heart", "加特林高射速叠满龙心", "Rapid fire stacks Eldwurm's Heart"),
                ],
            ),
            _route(
                "arrow_starcaller_snipe",
                "月光箭雨法爆流",
                "Moonlit Arrow Caster",
                "用月神之箭控制目标，找安全的位置引导群星风暴。法术棱镜能缩短施法间隔。",
                "Set up with Sacred Arrow and find a safe spot to channel Starstorm. Spell Prism helps with cooldowns.",
                ["超远箭雨", "法术爆发", "高难推荐"],
                ["Arrow Volley", "Spell Burst", "High Diff"],
                "高难推荐", "High Diff",
                ["starcallers_sight", "moonlit_fletching", "sunburst_quiver", "lightning_hands"],
                [
                    _s("item_yasha", "移速机动拉扯", "Early pace"),
                    _s("item_aether_lens", "拉长月箭射程", "Cast range safety"),
                    _s("item_void_stone", "回蓝不停射箭", "Mana sustain"),
                ],
                [
                    _a("item_dc_spell_prism", "无缝箭雨星落", "Core spell CDR"),
                    _a("item_dc_timeless_relic", "延长眩晕+法强", "Longer arrow stun"),
                    _a("item_dc_trident", "法物双修面板", "Hybrid tri-stat"),
                ],
                [
                    _s("item_ultimate_scepter", "月箭带星落质变", "Core Aghs volley"),
                    _s("item_octarine_core", "极致冷却缩减", "Nonstop arrow storm"),
                    _s("item_manta", "分身补输出解控", "Illusion + dispel"),
                    _s("item_swift_blink", "跳跃调整射角", "Snipe angle blink"),
                    _s("item_starforge", "大后期全能件", "Ultra-late scaling"),
                ],
                [
                    ("starcallers_sight", "moonlit_fletching", "双专属强化星落与月箭穿透", "Signature volley amplification"),
                    ("sunburst_quiver", "lightning_hands", "箭袋配雷电护手双特效", "Arrow hits chain lightning"),
                ],
            ),
            _route(
                "moonlight_squad_utility",
                "月行护卫团队流",
                "Moonstrider Utility",
                "用月行者鞍座与团队鞋光环保护队友，兼顾雷电控场与安全隐身救场。",
                "Team-oriented Mirana using Moonstrider Saddle, aura boots, and Moonlight rescues.",
                ["团队加速", "隐身救场", "稳健通关"],
                ["Squad Speed", "Stealth Save", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["moonstrider_saddle", "healing_hammer", "old_pebble", "frostbite_skull"],
                [
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_force_staff", "保人拉开身位", "Carry save tool"),
                    _s("item_dragon_lance", "安全远程消耗", "Safe poke range"),
                ],
                [
                    _a("item_dc_elven_tunic", "闪避攻速兼备", "IAS + dodge"),
                    _a("item_dc_force_boots", "解控高速风筝", "Dispel kite tool"),
                    _a("item_dc_trickster_cloak", "隐身双保险", "Stealth save"),
                ],
                [
                    _s("item_guardian_greaves", "团队抬血驱散", "Squad heal/dispel"),
                    _s("item_black_king_bar", "稳稳补齐输出", "Safe fight window"),
                    _s("item_aghanims_shard", "跳跃强化清波", "Leap wave utility"),
                    _s("item_wind_waker", "保命救人吹风", "Clutch save"),
                    _s("item_moon_shard", "后期补满攻速", "Late IAS boost"),
                ],
                [
                    ("moonstrider_saddle", "healing_hammer", "鞍座机动配完人之锤续航", "Agile mobility + team sustain"),
                    ("frostbite_skull", "old_pebble", "冰冻配石头稳锁高难精英", "Dual CC peel chain"),
                ],
            ),
        ],
        "hints": [
            _hint("moon_glaive", "moon_glaive_starfall", "T0 银夜战刃让白虎一跃成为清波怪物，优先弩炮与大炮。", "T0 Moon Glaive turns Mirana into a clear god; rush Daedalus.", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_greater_crit", "item_mjollnir"]),
            _hint("side_gunner", "moon_glaive_starfall", "侧翼机枪配加特林核心与跳跃攻速，输出直线爆炸。", "Pair Side Gunner with Gatling Core and Leap IAS.", ["item_dc_ballista", "item_dc_apex"], ["item_mjollnir", "item_satanic"]),
            _hint("starcallers_sight", "arrow_starcaller_snipe", "唤星者之视将群星风暴改为持续施法。先稳住怪群再引导，可搭配法术棱镜和永恒遗物。", "Starcaller's Sight turns Starstorm into a channel. Control the pack first, then try Spell Prism and Timeless Relic.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_ultimate_scepter", "item_octarine_core"]),
            _hint("eldwurms_heart", "moon_glaive_starfall", "龙心配三叉戟与怪蛇之息，高难 Boss 掉血如流水。", "Combine Eldwurm's Heart with Hydra's Breath for boss melts.", ["item_dc_trident", "item_dc_ballista"], ["item_hydras_breath", "item_greater_crit"]),
        ],
    },
    "muerta": {
        "routes": [
            _route(
                "gunslinger_glaive_storm",
                "双枪月刃弹射流",
                "Gunslinger Glaive Storm",
                "T0 银夜战刃配神枪手燧发枪与侧翼机枪，双枪被动全屏触发闪电与暴击。",
                "T0 Moon Glaive + Gunslinger turn every volley into double bouncing lightning crits.",
                ["双枪弹射", "清屏之王", "难5+ 主推"],
                ["Double Bounce", "Screen Wipe", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["moon_glaive", "side_gunner", "deadeye_flintlocks", "gatling_core"],
                [
                    _s("item_maelstrom", "双枪触发闪电", "Early dual procs"),
                    _s("item_dragon_lance", "安全输出距离", "Range buffer"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit spike"),
                ],
                [
                    _a("item_dc_ballista", "射程击退质变", "Range + knockback"),
                    _a("item_dc_vindicators_axe", "双枪攻速爆发", "Active IAS burst"),
                    _a("item_dc_apex", "终极智力暴涨", "Peak late INT"),
                ],
                [
                    _s("item_mjollnir", "双枪连锁雷暴", "Core proc weapon"),
                    _s("item_greater_crit", "全屏弹射暴击", "Bounce crit core"),
                    _s("item_hurricane_pike", "拉开身位防贴脸", "Self-peel range"),
                    _s("item_devastator", "破魔抗双修神器", "Magic-shred carry"),
                    _s("item_black_king_bar", "开大站桩输出", "Safe ult DPS"),
                    _s("item_hydras_breath", "毒伤范围扩AOE", "Poison splash"),
                ],
                [
                    ("moon_glaive", "side_gunner", "月刃配侧翼机枪双枪全屏弹", "Dual bouncing guns clear arenas"),
                    ("deadeye_flintlocks", "gatling_core", "燧发枪配加特林触发狂飙", "Flintlocks multiply Gatling procs"),
                ],
            ),
            _route(
                "pierce_veil_caster",
                "越界灵体法爆流",
                "Pierce the Veil Caster",
                "依托亡魂护符、越界行者之衣与血精石，强化大招期间魔法爆发与法血续航。",
                "Maximize Pierce the Veil magic output with Revenant Charm, Shroud, and Bloodstone.",
                ["魔法爆发", "法术吸血", "高难推荐"],
                ["Magic Burst", "Spell Lifesteal", "High Diff"],
                "高难推荐", "High Diff",
                ["revenant_charm", "veilwalkers_shroud", "arcane_bolt", "overload"],
                [
                    _s("item_voodoo_mask", "大招法血起步", "Early ult lifesteal"),
                    _s("item_kaya", "强化魔法普攻", "Early spell amp"),
                    _s("item_yasha", "移速拉扯走位", "Kiting speed"),
                ],
                [
                    _a("item_dc_spell_prism", "常驻越界大招", "High ult uptime"),
                    _a("item_dc_timeless_relic", "法强+沉默延长", "Calling + magic amp"),
                    _a("item_dc_telescope", "远程施法距离", "Cast range aura"),
                ],
                [
                    _s("item_bloodstone", "大招法血吸满", "Core ult sustain"),
                    _s("item_crellas_crozier", "法伤极致放大", "Core spell amp"),
                    _s("item_yasha_and_kaya", "双修核心提速", "Hybrid tempo"),
                    _s("item_octarine_core", "缩短大招空窗", "Max ult cycle"),
                    _s("item_starforge", "大后期终极件", "Ultra-late scaling"),
                ],
                [
                    ("revenant_charm", "veilwalkers_shroud", "亡魂护符配越界衣大招质变", "Dual signature ult powerup"),
                    ("arcane_bolt", "overload", "高频魔法触发天裔与闪电帽", "Arcane + Overload zap waves"),
                ],
            ),
            _route(
                "calling_frost_control",
                "无休弹幕控场流",
                "Restless Frost Control",
                "无休之弹配霜燃颅骨、蛇发女妖宝石与亲王短刀，风筝冻结所有突脸怪。",
                "Lock down waves with Restless Round, Frostbite Skull, and Prince's Knife hexes.",
                ["控场风筝", "减速冻结", "稳健通关"],
                ["CC Kiting", "Freeze Lock", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["restless_round", "frostbite_skull", "gorgons_gem", "eldwurms_heart"],
                [
                    _s("item_dragon_lance", "安全风筝射程", "Safe kiting range"),
                    _s("item_force_staff", "拉开距离工具", "Escape tool"),
                    _s("item_arcane_boots", "前期放波蓝量", "Mana sustain"),
                ],
                [
                    _a("item_dc_princes_knife", "双枪高频变羊", "Dual-shot hex proc"),
                    _a("item_wand_of_the_brine", "气泡驱散救命", "Bubble save"),
                    _a("item_slippers_of_the_abyss", "移速拉扯优势", "Kite speed"),
                ],
                [
                    _s("item_wind_waker", "危机吹风拉扯", "Clutch save tool"),
                    _s("item_swift_blink", "快速拉开枪位", "Reposition blink"),
                    _s("item_black_king_bar", "抗控保输出", "Resist disables while firing"),
                    _s("item_ultimate_scepter", "神杖控场补强", "Aghs control"),
                    _s("item_aghanims_shard", "大招增伤回血", "High-value shard"),
                ],
                [
                    ("frostbite_skull", "gorgons_gem", "冰冻配石化控死高难精英", "Layered freeze + petrify lock"),
                    ("restless_round", "eldwurms_heart", "无休连弹叠满龙心破防", "Endless shots stack Heart"),
                ],
            ),
        ],
        "hints": [
            _hint("moon_glaive", "gunslinger_glaive_storm", "T0 银夜战刃配女枪双枪直接封神，直奔雷锤+弩炮！", "T0 Moon Glaive breaks Muerta! Rush Mjollnir & Ballista.", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_mjollnir", "item_greater_crit"]),
            _hint("side_gunner", "gunslinger_glaive_storm", "侧翼机枪与大招魔法普攻绝配，补圣斧破魔抗。", "Pair Side Gunner with Parasma/Devastator to melt elites.", ["item_dc_ballista", "item_dc_apex"], ["item_devastator", "item_mjollnir"]),
            _hint("revenant_charm", "pierce_veil_caster", "亡魂护符让唤魂追击、沉默并减速敌人。可选血精石续航，魔晶则留意灵体散弹的击退与冷却词缀。", "Revenant Charm makes spirits chase, silence and slow. Try Bloodstone for sustain and check Shard options for knockback or cooldown.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_bloodstone", "item_crellas_crozier"]),
            _hint("frostbite_skull", "calling_frost_control", "霜燃颅骨配合双枪打控制，补亲王短刀高频变羊。", "Use Prince's Knife with dual shots for nonstop hexes.", ["item_dc_princes_knife", "item_wand_of_the_brine"], ["item_wind_waker", "item_swift_blink"]),
        ],
    },
    "oracle": {
        "routes": [
            _route(
                "promise_immortal_healer",
                "虚妄不死神奶流",
                "Immortal Promise Healer",
                "53.7% S 级版本真神！命运之轮+连线+法术棱镜让全队几乎全程无敌。",
                "53.7% S-tier god! Loop False Promise and Tether healing with max CDR.",
                ["S级真神", "无敌保人", "难5+ 主推"],
                ["S-Tier God", "Immortal Save", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["wheel_of_fortune", "fatespinners_threads", "tether", "shadow_wave"],
                [
                    _s("item_arcane_boots", "全队回蓝起步", "Squad mana base"),
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_aether_lens", "超远施法保命", "Safe Promise range"),
                ],
                [
                    _a("item_dc_spell_prism", "虚妄不死无缝", "Peak Promise CDR"),
                    _a("item_wand_of_the_brine", "气泡驱散双保", "Extra dispel save"),
                    _a("item_dc_telescope", "远距施法光环", "Squad range aura"),
                ],
                [
                    _s("item_guardian_greaves", "高频群奶驱散", "Core team heal"),
                    _s("item_octarine_core", "极致冷却压缩", "Max Promise uptime"),
                    _s("item_dc_boots_of_bearing", "移速攻速光环", "Mobility aura"),
                    _s("item_caduceus", "奶量全额翻倍", "Massive heal amp"),
                    _s("item_wind_waker", "自保救人吹风", "Clutch save item"),
                    _s("item_ultimate_scepter", "神杖增伤降疗", "Core Aghs upgrade"),
                ],
                [
                    ("wheel_of_fortune", "fatespinners_threads", "双专属让命运之轮无限滚雪球", "Signature fate duo multiplies saves"),
                    ("tether", "shadow_wave", "连线配暗影波瞬间抬满虚妄目标", "Tether + Wave top off Promise target"),
                ],
            ),
            _route(
                "flames_khanda_nuker",
                "绝刃涤罪法爆流",
                "Khanda Flames Nuker",
                "利用虚妄先知手稿、织焰者火花与绝刃，把短 CD 涤罪打成核弹。",
                "Turn Purifying Flames into rapid Khanda nukes via Manuscript and Pyromancer's Flint.",
                ["短CD法爆", "驱散斩杀", "高难推荐"],
                ["Rapid Nuke", "Dispel Burst", "High Diff"],
                "高难推荐", "High Diff",
                ["false_prophets_manuscripts", "pyromancers_flint", "arcane_bolt", "curiosity"],
                [
                    _s("item_phylactery", "绝刃前置增伤", "Builds into Khanda"),
                    _s("item_kaya", "强化涤罪伤害", "Early spell amp"),
                    _s("item_void_stone", "蓝量不停甩火", "Mana sustain"),
                ],
                [
                    _a("item_dc_khanda", "涤罪点名核爆", "Rapid Khanda burst"),
                    _a("item_dc_timeless_relic", "法强+禁锢延长", "Amp + longer root"),
                    _a("item_dc_devils_will", "极限法爆上限", "Peak nuke ceiling"),
                ],
                [
                    _s("item_crellas_crozier", "法伤极致放大", "Core spell amp"),
                    _s("item_ethereal_blade", "虚灵增伤救人", "Amp + save burst"),
                    _s("item_octarine_core", "无缝涤罪轰炸", "Spam cycle CDR"),
                    _s("item_arcane_blink", "快速施法缩CD", "Fast blink combo"),
                    _s("item_starforge", "后期全能升阶", "Ultra-late scaling"),
                ],
                [
                    ("false_prophets_manuscripts", "pyromancers_flint", "手稿配火花连环放大涤罪", "Signature combo amps Flames"),
                    ("arcane_bolt", "curiosity", "天裔之杖配大魔导师法杖轰炸", "Bolt spam powered by Curiosity"),
                ],
            ),
            _route(
                "shield_aura_anchor",
                "法衣结界盾奶流",
                "Shroud Barrier Anchor",
                "靠秘术师铠甲、全能圆环与血精石，正面帮前排吸收成吨法伤。",
                "Layer Arcanist's Armor, Purification, and Shroud buffs over the entire team.",
                ["法抗护盾", "团队容错", "稳健通关"],
                ["Magic Shield", "Team Bulk", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["purification", "veil_of_avernus", "gorgons_gem", "frostbite_skull"],
                [
                    _s("item_voodoo_mask", "补足自保续航", "Spell lifesteal"),
                    _s("item_buckler", "前期护甲光环", "Armor aura"),
                    _s("item_arcane_boots", "团队蓝量电池", "Squad mana"),
                ],
                [
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Magic barrier aura"),
                    _a("item_dc_paladin_sword", "全治疗量增幅", "Core heal boost"),
                    _a("item_dc_trickster_cloak", "隐身规避仇恨", "Stealth self-save"),
                ],
                [
                    _s("item_shivas_guard", "高护甲+减疗", "Armor + AoE slow"),
                    _s("item_bloodstone", "站场法术吸血", "Wave sustain"),
                    _s("item_guardian_greaves", "全队抬血驱散", "Squad heal/dispel"),
                    _s("item_black_king_bar", "确保大招开出", "Safe Promise cast"),
                    _s("item_aghanims_shard", "魔晶性价比神", "High-value shard"),
                ],
                [
                    ("purification", "veil_of_avernus", "圆环护盾搭面纱护住全场", "Layered shield + Veil tank"),
                    ("gorgons_gem", "frostbite_skull", "石化配冰冻防突脸保命", "Anti-dive dual lockdown"),
                ],
            ),
        ],
        "hints": [
            _hint("wheel_of_fortune", "promise_immortal_healer", "命运之轮直接走虚妄不死神奶流，直奔法术棱镜+玲珑心。", "Wheel of Fortune unlocks nonstop saves; rush Spell Prism.", ["item_dc_spell_prism", "item_wand_of_the_brine"], ["item_guardian_greaves", "item_octarine_core"]),
            _hint("tether", "promise_immortal_healer", "Tether 配神谕者大招等于全队满血复活甲，无脑冲奶装。", "Tether + False Promise is the strongest save engine.", ["item_wand_of_the_brine", "item_dc_telescope"], ["item_caduceus", "item_guardian_greaves"]),
            _hint("shadow_wave", "promise_immortal_healer", "暗影波群奶覆盖面广，补双蛇杖与卫士胫甲稳通难 5。", "Amplify Shadow Wave with Caduceus and Greaves.", ["item_dc_paladin_sword", "item_dc_spell_prism"], ["item_caduceus", "item_guardian_greaves"]),
            _hint("false_prophets_manuscripts", "flames_khanda_nuker", "手稿主打绝刃涤罪法爆，补克莱拉牧杖伤害非常夸张。", "Pivot to Khanda Flames Nuker with Crella's Crozier.", ["item_dc_khanda", "item_dc_timeless_relic"], ["item_crellas_crozier", "item_ethereal_blade"]),
        ],
    },
    "shredder": {
        "routes": [
            _route(
                "saw_turret_bloodstone",
                "血精电锯炮台流",
                "Bloodstone Saw Turret",
                "伐木机王牌组合！血精石硬顶怪潮，叠加基恩信标、扭曲锯刃与反螺旋疯狂收割。",
                "Frontline Bloodstone monster feeding T0 Beacons, Warped Saw, and Counter Helix.",
                ["血精法坦", "锯刃清波", "难5+ 主推"],
                ["Bloodstone Tank", "Saw Clear", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["deploy_turrets", "warped_saw", "counter_helix", "veil_of_avernus"],
                [
                    _s("item_voodoo_mask", "法术吸血起步", "Early spell lifesteal"),
                    _s("item_soul_booster", "血精石前置撑血", "HP/MP base"),
                    _s("item_kaya", "放大飞盘锯刃", "Early saw amp"),
                ],
                [
                    _a("item_dc_paladin_sword", "全治疗+吸血翻倍", "Core heal amp"),
                    _a("item_dc_giants_ring", "贴脸力量烫伤", "STR burn aura"),
                    _a("item_dc_arcanists_armor", "补足魔抗短板", "Fixes magic weakness"),
                ],
                [
                    _s("item_bloodstone", "永不掉血核心", "Core wave sustain"),
                    _s("item_shivas_guard", "高护甲+减速", "Armor + AoE slow"),
                    _s("item_octarine_core", "双锯盘无缝切", "Max saw uptime"),
                    _s("item_kaya_and_sange", "法强+状态抗性", "Tanky spell amp"),
                    _s("item_ultimate_scepter", "护甲盾爆神杖", "Aghs Reactive shield"),
                    _s("item_crellas_crozier", "锯刃伤害暴涨", "Major spell amp"),
                ],
                [
                    ("deploy_turrets", "warped_saw", "信标炮台配扭曲锯刃无情收割", "Turrets + Warped Saw shred waves"),
                    ("veil_of_avernus", "counter_helix", "面纱减伤贴脸触发满额反螺旋", "Frontline Veil fuels Helix spins"),
                ],
            ),
            _route(
                "totem_thorn_bruiser",
                "图腾锯链肉盾流",
                "Totem Thorn Bruiser",
                "T0 尼西埃图腾配带刺护板、生命锯链与爆炸靴，越挨打越能反伤回血。",
                "Turn Reactive Armor stacks into offensive reflection with Nishai Totem and Barbed Plate.",
                ["超厚护甲", "反伤爆坦", "稳健通关"],
                ["Armor Fortress", "Reflect Tank", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["nishai_totem", "barbed_plate", "lifeline_chain", "proximity_mine"],
                [
                    _s("item_arcane_boots", "前期放锯蓝量", "Mana sustain"),
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_blink", "跳入怪堆反伤", "Dive into waves"),
                ],
                [
                    _a("item_dc_havoc_hammer", "力量震荡击退", "STR knockback nuke"),
                    _a("item_dc_minotaur_horn", "魔免防破被动", "Protects Reactive"),
                    _a("item_dc_spell_prism", "高频锯链位移", "Lower Q/W/R CD"),
                ],
                [
                    _s("item_guardian_greaves", "驱散抬血护甲", "Dispel + armor"),
                    _s("item_assault", "护甲光环核心", "Squad armor aura"),
                    _s("item_overwhelming_blink", "跳脸炸人群", "STR blink slam"),
                    _s("item_black_king_bar", "防被破被动集火", "Safe tank window"),
                    _s("item_aghanims_shard", "喷火器灼烧补伤", "Flamethrower value"),
                ],
                [
                    ("nishai_totem", "barbed_plate", "T0图腾配带刺护板硬抗全屏", "T0 Totem + Barbed Plate fortress"),
                    ("lifeline_chain", "proximity_mine", "锯链滑行沿路铺满爆炸靴", "Chain across packs dropping mines"),
                ],
            ),
            _route(
                "whirlwind_ward_nuker",
                "旋风巫毒法爆流",
                "Whirlwind Ward Nuker",
                "旋风装置配巫毒法杖与秘奥闪光，来回拉链瞬间蒸发高难精英群。",
                "Speed-zip with Whirlwind Rig, Death Ward, and Arcane Blink for blazing AoE DPS.",
                ["高速拉链", "法术爆发", "高难推荐"],
                ["Fast Zip", "Spell Burst", "High Diff"],
                "高难推荐", "High Diff",
                ["whirlwind_rig", "death_ward", "trample_hooves", "old_pebble"],
                [
                    _s("item_kaya", "法强蓝量起步", "Early spell amp"),
                    _s("item_blink", "跳入拉链起手", "Blink zip setup"),
                    _s("item_void_stone", "回蓝不停甩锯", "Mana regen"),
                ],
                [
                    _a("item_dc_timeless_relic", "法强+减速延长", "Spell & debuff amp"),
                    _a("item_dc_vermillion_robe", "低血爆发反杀", "Low-HP surge"),
                    _a("item_dc_devils_will", "极限法术伤害", "Max nuke ceiling"),
                ],
                [
                    _s("item_arcane_blink", "快放缩CD拉链", "Fast blink-saw loop"),
                    _s("item_crellas_crozier", "锯刃法爆核心", "Core spell amp"),
                    _s("item_wind_waker", "危急吹风拉扯", "Emergency reset"),
                    _s("item_octarine_core", "无限拉链飞盘", "Max cast cadence"),
                    _s("item_starforge", "后期全能毕业", "Late finisher"),
                ],
                [
                    ("whirlwind_rig", "death_ward", "旋风装置搭巫毒棒清场飞快", "Whirlwind + Ward melt crowds"),
                    ("trample_hooves", "old_pebble", "踏爪机动配老石头打断", "Mobile stomp + stun"),
                ],
            ),
        ],
        "hints": [
            _hint("deploy_turrets", "saw_turret_bloodstone", "T0 基恩信标配血精伐木机，双核无脑平推难 5。", "T0 Beacons + Bloodstone Timber dominate N5+ waves.", ["item_dc_paladin_sword", "item_dc_arcanists_armor"], ["item_bloodstone", "item_shivas_guard"]),
            _hint("nishai_totem", "totem_thorn_bruiser", "T0 尼西埃图腾补齐坦度与续航，搭配秘术师铠甲无敌。", "Stack Arcanist's Armor & Greaves with T0 Nishai Totem.", ["item_dc_arcanists_armor", "item_dc_giants_ring"], ["item_guardian_greaves", "item_assault"]),
            _hint("warped_saw", "saw_turret_bloodstone", "扭曲锯刃直冲血精石+克莱拉牧杖，锯片伤害爆炸。", "Scale Warped Saw with Bloodstone & Crella's Crozier.", ["item_dc_paladin_sword", "item_dc_giants_ring"], ["item_bloodstone", "item_crellas_crozier"]),
            _hint("lifeline_chain", "totem_thorn_bruiser", "生命锯链主打高频穿梭，补法术棱镜+魔晶喷火器。", "Add Spell Prism & Shard to spam Lifeline Chain zips.", ["item_dc_spell_prism", "item_dc_havoc_hammer"], ["item_octarine_core", "item_aghanims_shard"]),
        ],
    },
    "snapfire": {
        "routes": [
            _route(
                "shredder_glaive_auto",
                "银月机枪弹射流",
                "Glaive Shredder Auto",
                "T0 银夜战刃配散射铁手与自动火炮，霹雳铁手化身全屏弹射机枪。",
                "T0 Moon Glaive + Spread Shooter turn Lil' Shredder into screen-wide artillery.",
                ["全屏弹射", "机枪物理", "难5+ 主推"],
                ["Bounce Volley", "Artillery DPS", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["moon_glaive", "side_gunner", "spread_shooter", "autocannon"],
                [
                    _s("item_dragon_lance", "安全输出射程", "Safe range opener"),
                    _s("item_lesser_crit", "铁手暴击前置", "Early Shredder crit"),
                    _s("item_maelstrom", "加速清波过渡", "Wave clear proc"),
                ],
                [
                    _a("item_dc_ballista", "射程击退质变", "Range + knockback"),
                    _a("item_dc_vindicators_axe", "铁手攻速爆发", "Active IAS burst"),
                    _a("item_dc_apex", "全属性大核", "Peak late stats"),
                ],
                [
                    _s("item_greater_crit", "全屏弹射暴击", "Core Shredder crit"),
                    _s("item_mjollnir", "高频触发闪电", "Chain proc storm"),
                    _s("item_hurricane_pike", "推开突脸怪", "Self-peel range"),
                    _s("item_satanic", "站桩吸血保底", "Instant full heal"),
                    _s("item_hydras_breath", "毒伤溅射破防", "Poison AoE spread"),
                    _s("item_black_king_bar", "站稳打完弹匣", "Safe salvo window"),
                ],
                [
                    ("moon_glaive", "side_gunner", "月刃弹射与侧翼机枪双倍清屏", "Dual bouncing artillery clear"),
                    ("spread_shooter", "autocannon", "双专属强化铁手覆盖全屏", "Signature Shredder overdrive"),
                ],
            ),
            _route(
                "dragon_kiss_mortar",
                "龙炎蜥蜴炮轰流",
                "Dragon Mortar Caster",
                "围绕龙炎炮弹、龙心与永恒遗物，把蜥蜴绝吻变成毁灭级灼烧炮阵。",
                "Empower Mortimer Kisses with Dragon Shells, Eldwurm's Heart, and Timeless Relic.",
                ["超远炮轰", "AOE灼烧", "高难推荐"],
                ["Long Mortar", "Burn AoE", "High Diff"],
                "高难推荐", "High Diff",
                ["dragon_shells", "eldwurms_heart", "frostbite_skull", "whirling_death"],
                [
                    _s("item_kaya", "强化炮弹伤害", "Early spell amp"),
                    _s("item_voodoo_mask", "法术吸血续航", "Spell lifesteal"),
                    _s("item_arcane_boots", "前期放炮蓝量", "Mana sustain"),
                ],
                [
                    _a("item_dc_timeless_relic", "灼烧减速延长", "Burn & spell amp"),
                    _a("item_dc_spell_prism", "缩短绝吻冷却", "Lower ult cooldown"),
                    _a("item_dc_telescope", "施法射程光环", "Massive mortar range"),
                ],
                [
                    _s("item_octarine_core", "高频蜥蜴炮击", "Max mortar uptime"),
                    _s("item_bloodstone", "站场法术吸血", "Core wave sustain"),
                    _s("item_kaya_and_sange", "法强+肉度抗控", "Tanky artillery"),
                    _s("item_ultimate_scepter", "吐队友开团", "Aghs Gobble utility"),
                    _s("item_starforge", "大后期终极件", "Ultra-late scaling"),
                ],
                [
                    ("dragon_shells", "eldwurms_heart", "龙炎炮弹配龙心持续溶怪", "Dragon burn amplified by Heart"),
                    ("frostbite_skull", "whirling_death", "冰冻控住怪群吃满电锯炮", "Freeze holds packs for artillery"),
                ],
            ),
            _route(
                "cookie_support_tank",
                "翻糖饼干辅助流",
                "Cookie Squad Utility",
                "用翻糖饼干与气泡魔杖强化团队位移护盾，辅以缚灵索稳控清波。",
                "Support allies with Sugarsnaps cookies, Gleipnir roots, and Wand of the Brine.",
                ["团队护盾", "控制辅助", "稳健通关"],
                ["Squad Save", "CC Utility", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["sugarsnaps", "trample_hooves", "gummy_vitamin", "oyo_malt_draught"],
                [
                    _s("item_rod_of_atos", "缚灵索前置", "Root setup"),
                    _s("item_force_staff", "推推保人工具", "Save & kite"),
                    _s("item_buckler", "前期护甲光环", "Team armor"),
                ],
                [
                    _a("item_wand_of_the_brine", "气泡驱散救人", "Bubble dispel save"),
                    _a("item_dc_paladin_sword", "放大饼干奶量", "Boosts cookie heal"),
                    _a("item_necronomicon_4", "召唤补足清波", "Bonus wave push"),
                ],
                [
                    _s("item_gungir", "大范围缚灵", "AoE root setup"),
                    _s("item_wind_waker", "保命救人吹风", "Clutch save"),
                    _s("item_aghanims_shard", "饼干带炎浆爆", "Value shard"),
                    _s("item_caduceus", "光环增益强化", "Team aura amp"),
                    _s("item_black_king_bar", "确保安全救人", "Safe support play"),
                ],
                [
                    ("sugarsnaps", "trample_hooves", "饼干配踏爪高机动救人控怪", "Mobile cookie stun combo"),
                    ("gummy_vitamin", "oyo_malt_draught", "双补给拉满全队生存容错", "Extra durability & sustain"),
                ],
            ),
        ],
        "hints": [
            _hint("moon_glaive", "shredder_glaive_auto", "T0 银夜战刃配霹雳铁手直接化身炮台魔王，冲弩炮+大炮。", "T0 Moon Glaive turbocharges Lil' Shredder; rush Daedalus.", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_greater_crit", "item_mjollnir"]),
            _hint("side_gunner", "shredder_glaive_auto", "侧翼机枪与弹射铁手叠加，补雷锤与怪蛇之息清屏。", "Stack Mjollnir & Hydra's Breath with Side Gunner.", ["item_dc_ballista", "item_dc_apex"], ["item_mjollnir", "item_hydras_breath"]),
            _hint("dragon_shells", "dragon_kiss_mortar", "龙炎炮弹走炮轰法爆流，补永恒遗物与血精石。", "Build Timeless Relic & Bloodstone for Mortar artillery.", ["item_dc_timeless_relic", "item_dc_spell_prism"], ["item_octarine_core", "item_bloodstone"]),
            _hint("sugarsnaps", "cookie_support_tank", "翻糖饼干走团队控制辅助，配缚灵索与苍洋魔杖。", "Pivot to Cookie Support with Gleipnir & Brine Wand.", ["item_wand_of_the_brine", "item_dc_paladin_sword"], ["item_gungir", "item_aghanims_shard"]),
        ],
    },
    "sniper": {
        "routes": [
            _route(
                "glaive_gatling_turret",
                "加特林月刃炮台流",
                "Gatling Glaive Sniper",
                "火枪绝对天花板！T0 月刃+加特林核心+侧翼机枪，超远距离全屏融化怪潮。",
                "Peak Sniper! T0 Moon Glaive + Gatling Core + Side Gunner shred from off-screen.",
                ["全屏弹射", "超远射程", "难5+ 主推"],
                ["Bounce Volley", "Max Range", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["moon_glaive", "gatling_core", "side_gunner", "eldwurms_heart"],
                [
                    _s("item_dragon_lance", "前期安全距离", "Safe range opener"),
                    _s("item_maelstrom", "高速清波过渡", "Early wave proc"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit spike"),
                ],
                [
                    _a("item_dc_ballista", "超远射程+击退", "GOD-tier range/push"),
                    _a("item_dc_vindicators_axe", "狂战攻速爆发", "Active IAS burst"),
                    _a("item_dc_apex", "终极敏捷暴涨", "Peak late AGI"),
                ],
                [
                    _s("item_greater_crit", "全屏弹射暴击", "Core bounce crit"),
                    _s("item_mjollnir", "高频连锁雷暴", "Core proc weapon"),
                    _s("item_satanic", "超远一口回满", "Instant full heal"),
                    _s("item_butterfly", "敏捷闪避攻速", "AGI evasion core"),
                    _s("item_hurricane_pike", "推开突脸保命", "Anti-dive pike"),
                    _s("item_monkey_king_bar", "无视闪避必中", "True Strike DPS"),
                ],
                [
                    ("moon_glaive", "side_gunner", "月刃弹射配侧翼机枪全屏覆盖", "Glaive + Gunner blanket entire map"),
                    ("gatling_core", "eldwurms_heart", "加特林高射速瞬间叠满龙心", "Rapid bullets stack Heart shred"),
                ],
            ),
            _route(
                "flak_drum_clear",
                "弹鼓高射扫荡流",
                "Flak Drum Clear",
                "弹鼓+高射炮弹+短管枪筒，无情扫平小怪海并兼顾邪恶之颚破甲。",
                "Pair Drum Magazine, Flak Bombs, and Sawed-Off Barrel for relentless AoE mowing.",
                ["AOE扫荡", "弹匣连发", "高难推荐"],
                ["AoE Mowing", "Rapid Mag", "High Diff"],
                "高难推荐", "High Diff",
                ["drum_magazine", "flak_bombs", "sawed_off_barrel", "jaw_of_the_vile"],
                [
                    _s("item_mask_of_madness", "前期爆速扫怪", "Fast early IAS"),
                    _s("item_dragon_lance", "安全站位射程", "Safe positioning"),
                    _s("item_yasha", "移速拉扯提速", "Tempo pace"),
                ],
                [
                    _a("item_dc_elven_tunic", "攻速闪避双修", "IAS + evasion"),
                    _a("item_slippers_of_the_abyss", "移速防被包围", "Kite mobility"),
                    _a("item_treads_of_ermacor", "全面属性面板", "Balanced stats"),
                ],
                [
                    _s("item_hydras_breath", "毒伤范围扩AOE", "Poison splash"),
                    _s("item_moon_shard", "极致攻速扫射", "Max attack speed"),
                    _s("item_skadi", "减速限疗控怪", "Wave slow + anti-heal"),
                    _s("item_black_king_bar", "关键防突脸控", "Safe firing window"),
                    _s("item_swift_blink", "迅速换点拉扯", "Reposition blink"),
                ],
                [
                    ("drum_magazine", "flak_bombs", "大弹鼓无限供给高射炮弹", "Bottomless mag fuels Flak Bombs"),
                    ("sawed_off_barrel", "jaw_of_the_vile", "短管散射快速叠满破防", "Spread shots stack Jaw shred"),
                ],
            ),
            _route(
                "assassinate_khanda_snipe",
                "暗杀绝刃狙神流",
                "Khanda Assassinate",
                "利用训练瞄准镜、绝刃与望远镜把大招暗杀打成超远频发核弹。",
                "Turn Assassinate into a spammy boss nuke via Khanda, Telescope, and Aghs.",
                ["超远狙杀", "控制打断", "稳健通关"],
                ["Boss Snipe", "Long Interrupt", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["training_scope", "death_ward", "kazurai_katana", "tailwind"],
                [
                    _s("item_phylactery", "绝刃前置增伤", "Builds into Khanda"),
                    _s("item_kaya", "强化散弹暗杀", "Early spell amp"),
                    _s("item_force_staff", "保命拉开距离", "Escape tool"),
                ],
                [
                    _a("item_dc_khanda", "暗杀触发核爆", "Assassinate nuke"),
                    _a("item_dc_telescope", "射程光环再+远", "Absurd range aura"),
                    _a("item_dc_spell_prism", "高频暗杀循环", "Lower ult cooldown"),
                ],
                [
                    _s("item_ultimate_scepter", "暗杀出手更快并眩晕", "Faster shots with a stun"),
                    _s("item_kaya_and_sange", "法强生存兼顾", "Caster durability"),
                    _s("item_greater_crit", "暗杀联动暴击", "Crit ult scaling"),
                    _s("item_wind_waker", "保命防切吹风", "Clutch save"),
                    _s("item_aghanims_shard", "震荡手雷推怪", "Knockback escape"),
                ],
                [
                    ("training_scope", "kazurai_katana", "瞄准镜配陆行太刀狙杀 Boss", "Scoped crits + Katana bleed"),
                    ("death_ward", "tailwind", "巫毒棒守身配顺风移速拉扯", "Ward peels while kiting"),
                ],
            ),
        ],
        "hints": [
            _hint("moon_glaive", "glaive_gatling_turret", "T0 银夜战刃配火枪全游最强清屏之一，必拿弩炮+大炮！", "T0 Moon Glaive makes Sniper unstoppable; rush Ballista!", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_greater_crit", "item_mjollnir"]),
            _hint("gatling_core", "glaive_gatling_turret", "加特林核心配雷神之锤攻速拉满，怪根本近不了身。", "Gatling Core + Mjollnir shred packs off-screen.", ["item_dc_ballista", "item_dc_apex"], ["item_mjollnir", "item_satanic"]),
            _hint("side_gunner", "glaive_gatling_turret", "侧翼机枪与超远射程绝配，补飓风长戟稳保生存。", "Layer Side Gunner with Hurricane Pike & Daedalus.", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_hurricane_pike", "item_greater_crit"]),
            _hint("training_scope", "assassinate_khanda_snipe", "训练瞄准镜使暗杀能穿透目标。补绝刃与神杖，瞄准更快并能眩晕目标。", "Training Scope lets Assassinate pierce its target. Try Khanda and Scepter for a faster shot that stuns.", ["item_dc_khanda", "item_dc_telescope"], ["item_ultimate_scepter", "item_greater_crit"]),
        ],
    },
    "spirit_breaker": {
        "routes": [
            _route(
                "bash_charge_bruiser",
                "冲撞重击铁牛流",
                "Charge Bash Bruiser",
                "依托狂乱哨声、踏之爪与位面转移护手，把高移速转化为巨额重击伤害。",
                "Convert extreme movement speed into massive Greater Bash procs via Whistles & Hooves.",
                ["冲撞控场", "移速转伤", "高难主推"],
                ["Speed-to-Dmg", "Bash Control", "Meta Pick"],
                "难5+ 主推", "N5+ pick",
                ["frenzied_whistle", "trample_hooves", "tailwind", "planeshifting_gauntlets"],
                [
                    _s("item_phase_boots", "移速重击起步", "Speed bash opener"),
                    _s("item_wind_lace", "性价比移速", "Cheap speed scaling"),
                    _s("item_vanguard", "冲阵抗伤格挡", "Charge block"),
                ],
                [
                    _a("item_slippers_of_the_abyss", "移速转伤质变", "Core speed spike"),
                    _a("item_dc_havoc_hammer", "力量撞击爆发", "STR slam nuke"),
                    _a("item_dc_minotaur_horn", "免费魔免冲阵", "Safe charge window"),
                ],
                [
                    _s("item_overwhelming_blink", "跳撞连环重击", "Explosive engage"),
                    _s("item_assault", "护甲攻速光环", "Squad armor aura"),
                    _s("item_shivas_guard", "高护甲+减速", "Armor + AoE slow"),
                    _s("item_black_king_bar", "确保冲穿怪潮", "Safe charge tank"),
                    _s("item_octarine_core", "无限冲锋控场", "Constant Charge CD"),
                    _s("item_ristuls_devotion", "高难光环坦度", "Raid aura tank"),
                ],
                [
                    ("frenzied_whistle", "tailwind", "双移速神物让每脚重击翻倍", "Massive speed-to-bash scaling"),
                    ("trample_hooves", "planeshifting_gauntlets", "踏爪冲锋触发位面重击", "Trample chains gauntlet slams"),
                ],
            ),
            _route(
                "bristle_mine_tank",
                "刺背雷牛反伤流",
                "Bristle Mine Tank",
                "T0 刺背背甲配爆炸靴与反螺旋，冲入怪堆吃伤反爆稳救冷门白牛。",
                "Save SB's D-tier win rate with T0 Bristleback, Proximity Mines, and Counter Helix.",
                ["前排反伤", "爆炸清波", "稳健通关"],
                ["Thorns Tank", "Mine Clear", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["bristleback", "proximity_mine", "counter_helix", "veil_of_avernus"],
                [
                    _s("item_vanguard", "前期抗波格挡", "Early tank base"),
                    _s("item_buckler", "护甲光环过渡", "Team armor"),
                    _s("item_bracer", "便宜撑血力量", "Cheap STR HP"),
                ],
                [
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Magic barrier aura"),
                    _a("item_dc_paladin_sword", "回血续航保底", "Heal sustain"),
                    _a("item_dc_giants_ring", "冲撞烫伤光环", "STR burn ring"),
                ],
                [
                    _s("item_shivas_guard", "高甲贴脸反伤", "Armor + AoE slow"),
                    _s("item_assault", "补足护甲降甲", "Squad armor aura"),
                    _s("item_ristuls_devotion", "全队肉度光环", "Team durability"),
                    _s("item_wind_waker", "保命脱战吹风", "Emergency save"),
                    _s("item_ultimate_scepter", "减CD盾击防控制", "Aghs Planar Pocket"),
                ],
                [
                    ("bristleback", "counter_helix", "T0刺背搭反螺旋救活冲撞前排", "Dual reflect makes SB viable"),
                    ("proximity_mine", "veil_of_avernus", "冲入人群下雷配面纱减伤", "Charge drops mines under Veil"),
                ],
            ),
            _route(
                "dice_caustic_proc",
                "骰子腐毒爆波流",
                "Heavy Dice Caustic",
                "沉重骰子、统帅华服配王之钳，靠高频冲撞引爆连环毒爆清场。",
                "Trigger chain Caustic Finale pops using Heavy Dice, Regalia, and rapid pushes.",
                ["连环爆破", "功能团队", "趣味爽玩"],
                ["Chain Pop", "Team Buff", "Fun Off-Meta"],
                "高难推荐", "High Diff",
                ["heavy_dice", "imperators_regalia", "caustic_finale", "jaw_of_the_vile"],
                [
                    _s("item_orb_of_frost", "前期粘人减速", "Early slow"),
                    _s("item_blink", "快速换向撞击", "Reposition blink"),
                    _s("item_phase_boots", "移速穿怪撞击", "Phase speed"),
                ],
                [
                    _a("item_dc_spell_prism", "无缝冲锋大招", "Charge/Ult CDR"),
                    _a("item_dc_princes_knife", "冲撞附加变羊", "Extra hex lock"),
                    _a("item_dc_timeless_relic", "延长眩晕控制", "Longer bash stun"),
                ],
                [
                    _s("item_octarine_core", "无限冲锋引爆", "Max push uptime"),
                    _s("item_berserkers_sabatons", "极致移速攻速", "Speed boot core"),
                    _s("item_aghanims_shard", "魔晶性价比神", "Key shard value"),
                    _s("item_starforge", "大后期补属性", "Late scaling"),
                ],
                [
                    ("heavy_dice", "caustic_finale", "骰子重击触发大范围连环毒爆", "Charge pops chain Caustic blasts"),
                    ("imperators_regalia", "jaw_of_the_vile", "华服增益团队叠加破防", "Regalia buff + Jaw shred"),
                ],
            ),
        ],
        "hints": [
            _hint("bristleback", "bristle_mine_tank", "白牛救星 T0 刺背背甲！走肉盾反伤流最稳。", "T0 Bristleback carries SB! Stack armor & Arcanist's Armor.", ["item_dc_arcanists_armor", "item_dc_paladin_sword"], ["item_shivas_guard", "item_ristuls_devotion"]),
            _hint("frenzied_whistle", "bash_charge_bruiser", "狂乱哨声配合深渊便鞋，把移速堆成爆炸重击。", "Stack movement speed with Slippers of the Abyss!", ["item_slippers_of_the_abyss", "item_dc_havoc_hammer"], ["item_overwhelming_blink", "item_octarine_core"]),
            _hint("proximity_mine", "bristle_mine_tank", "冲撞沿路埋爆炸靴，清波效率直接翻倍。", "Drop Proximity Mines on charge paths to clear waves.", ["item_dc_giants_ring", "item_dc_arcanists_armor"], ["item_shivas_guard", "item_assault"]),
            _hint("caustic_finale", "dice_caustic_proc", "王之钳补足白牛最缺的清怪能力，补法术棱镜无限撞。", "Caustic Finale fixes SB wave clear; rush Spell Prism.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_octarine_core", "item_berserkers_sabatons"]),
        ],
    },
    "techies": {
        "routes": [
            _route(
                "mine_turret_apocalypse",
                "信标地雷核爆流",
                "Beacon Mine Apocalypse",
                "爆炸性军械+集束电荷+T0 基恩信标，整个地图化身连锁雷区！",
                "Blanket the arena with Bombastic Ordnance, Cluster Charge, and T0 Beacons.",
                ["全屏雷区", "召唤清波", "难5+ 主推"],
                ["Minefield", "Turret Clear", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["bombastic_ordnance", "cluster_charge", "deploy_turrets", "death_ward"],
                [
                    _s("item_arcane_boots", "前期埋雷蓝量", "Early mine mana"),
                    _s("item_kaya", "放大地雷伤害", "Early nuke amp"),
                    _s("item_aether_lens", "安全远程布雷", "Safe mine range"),
                ],
                [
                    _a("item_dc_spell_prism", "首合减CD疯狂埋雷", "Max mine/beacon CDR"),
                    _a("item_dc_timeless_relic", "爆炸增伤+沉默", "Spell & debuff amp"),
                    _a("item_necronomicon_4", "召唤大军扩容", "Extra summon DPS"),
                ],
                [
                    _s("item_octarine_core", "全图铺雷永动机", "Core CDR engine"),
                    _s("item_crellas_crozier", "地雷核爆质变", "Core spell amp"),
                    _s("item_shivas_guard", "聚怪减速踩雷", "AoE slow into mines"),
                    _s("item_bloodstone", "法术吸血续航", "Wave sustain"),
                    _s("item_arcane_blink", "跳雷爆发缩CD", "Fast blink-blast"),
                    _s("item_ultimate_scepter", "神杖雷区质变", "Core Aghs minefield"),
                ],
                [
                    ("bombastic_ordnance", "deploy_turrets", "军械地雷配基恩信标清屏第一", "Ordnance + Beacons obliterate waves"),
                    ("cluster_charge", "death_ward", "集束电荷引爆配合巫毒棒扫场", "Cluster blasts + Death Ward DPS"),
                ],
            ),
            _route(
                "coil_medic_support",
                "备用线圈奶雷流",
                "Coil Medic Support",
                "借助医疗弹簧、备用线圈与卫士胫甲，打造能爆能奶的高容错阵地。",
                "Turn mines into safe team healing zones with Medic Spring, Coil, and Greaves.",
                ["阵地奶量", "功能辅助", "稳健通关"],
                ["Zone Heal", "Team Utility", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["medic_spring", "spare_coil", "veil_of_avernus", "froglings"],
                [
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_force_staff", "保命救人位移", "Carry save tool"),
                    _s("item_rod_of_atos", "缚灵索控怪", "Trap mobs on mines"),
                ],
                [
                    _a("item_wand_of_the_brine", "气泡驱散救人", "Bubble dispel save"),
                    _a("item_dc_arcanists_armor", "团队魔抗+反伤", "Magic barrier aura"),
                    _a("item_dc_telescope", "超远布雷光环", "Squad cast range"),
                ],
                [
                    _s("item_guardian_greaves", "全队抬血驱散", "Squad heal/dispel"),
                    _s("item_gungir", "大范围缚灵定怪", "AoE root on mines"),
                    _s("item_dc_boots_of_bearing", "团队移速光环", "Team speed aura"),
                    _s("item_wind_waker", "保命风筝吹风", "Clutch save"),
                    _s("item_caduceus", "光环疗效放大", "Aura amp"),
                ],
                [
                    ("medic_spring", "spare_coil", "医疗弹簧配备用线圈阵地永续", "Signature spring + coil sustain"),
                    ("veil_of_avernus", "froglings", "面纱减伤配青蛙铃铛控场", "Veil buffer + frogling harass"),
                ],
            ),
            _route(
                "supernova_blast_suicide",
                "凤凰自爆核弹流",
                "Supernova Blast Nuke",
                "凤凰余烬配炘之烈焰与浩劫巨锤，自爆跳脸一击融化大片精英怪。",
                "Dive packs with Blast Off!, Supernova ember, and Havoc Hammer for massive nukes.",
                ["跳脸核爆", "余烬灼烧", "趣味高伤"],
                ["Dive Nuke", "Burn Blast", "High Burst"],
                "趣味高伤", "High Burst",
                ["supernova", "fire_remnant", "arcane_bolt", "gorgons_gem"],
                [
                    _s("item_blink", "快速切入爆破", "Dive setup blink"),
                    _s("item_voodoo_mask", "法术吸血补血", "Spell lifesteal"),
                    _s("item_kaya", "爆发伤害前置", "Spell amp opener"),
                ],
                [
                    _a("item_dc_havoc_hammer", "自爆后补震荡", "Follow-up slam"),
                    _a("item_dc_devils_will", "极限法爆上限", "Peak nuke damage"),
                    _a("item_dc_force_boots", "自爆后急速撤离", "Dispel escape"),
                ],
                [
                    _s("item_arcane_blink", "瞬发爆破连招", "Fast blast-off"),
                    _s("item_shivas_guard", "落地护甲减速", "Armor + AoE slow"),
                    _s("item_bloodstone", "自爆瞬间吸满", "Full blast heal"),
                    _s("item_black_king_bar", "防打断稳落地", "Safe dive window"),
                    _s("item_starforge", "大后期爆发", "Ultra-late scaling"),
                ],
                [
                    ("supernova", "fire_remnant", "自爆落地接凤凰余烬与烈焰", "Blast Off! triggers burn carpet"),
                    ("arcane_bolt", "gorgons_gem", "石化锁怪吃满天裔补伤", "Petrify locks targets for bolts"),
                ],
            ),
        ],
        "hints": [
            _hint("bombastic_ordnance", "mine_turret_apocalypse", "爆炸性军械是炸弹人灵魂，直奔法术棱镜+玲珑心！", "Bombastic Ordnance defines Techies; rush Spell Prism!", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_octarine_core", "item_crellas_crozier"]),
            _hint("deploy_turrets", "mine_turret_apocalypse", "T0 基恩信标与地雷双倍封锁全图，补冥灵书稳通。", "Pair T0 Beacons with mines and Necronomicon 4.", ["item_necronomicon_4", "item_dc_spell_prism"], ["item_octarine_core", "item_ultimate_scepter"]),
            _hint("medic_spring", "coil_medic_support", "医疗弹簧可转型阵地辅助，配缚灵索把怪锁雷上。", "Play Coil Medic with Gleipnir to root packs on mines.", ["item_wand_of_the_brine", "item_dc_telescope"], ["item_gungir", "item_guardian_greaves"]),
            _hint("supernova", "supernova_blast_suicide", "凤凰余烬适合玩跳脸核爆，必补血精石和 BKB。", "Grab Bloodstone & BKB to survive Supernova dives.", ["item_dc_devils_will", "item_dc_havoc_hammer"], ["item_bloodstone", "item_arcane_blink"]),
        ],
    },
    "troll_warlord": {
        "routes": [
            _route(
                "fervor_battle_cleave",
                "狂热狂战分裂流",
                "Fervor Cleave Berserker",
                "叠满狂热攻速配飞斧戏法、狂战斧与大炮，近战斧头瞬间劈碎怪潮。",
                "Max Fervor IAS with Trick Hatchets, Battle Fury, and Daedalus to mow through waves.",
                ["超高攻速", "分裂清波", "难5+ 主推"],
                ["Max IAS", "Cleave Clear", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["trick_hatchets", "berserkers_kit", "jaw_of_the_vile", "eldwurms_heart"],
                [
                    _s("item_bfury", "清波刷钱核心", "Core cleave farm"),
                    _s("item_lesser_crit", "暴击前置件", "Early crit spike"),
                    _s("item_lifesteal", "前期吸血站桩", "Early sustain"),
                ],
                [
                    _a("item_dc_vindicators_axe", "狂战攻速爆发", "Active IAS burst"),
                    _a("item_dc_paladin_sword", "不死吸血核心", "Core lifesteal amp"),
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee reach + maim"),
                ],
                [
                    _s("item_greater_crit", "极限暴击融化", "Core cleave crits"),
                    _s("item_satanic", "开大一口吸满", "Instant full heal"),
                    _s("item_butterfly", "敏捷闪避攻速", "AGI evasion core"),
                    _s("item_moon_shard", "补足持续攻速", "Sustain attack speed"),
                    _s("item_black_king_bar", "开大防风筝控", "Safe ult DPS"),
                    _s("item_skadi", "减速限疗粘人", "Boss slow & anti-heal"),
                ],
                [
                    ("trick_hatchets", "jaw_of_the_vile", "飞斧戏法高频叠加邪恶之颚破防", "Hatchets rapidly stack Jaw shred"),
                    ("berserkers_kit", "eldwurms_heart", "狂战器具配龙心单挑秒杀 Boss", "Peak Fervor stacks Heart fast"),
                ],
            ),
            _route(
                "rage_lightning_proc",
                "狂暴雷锤特效流",
                "Rage Lightning Proc",
                "依托狂暴乐队、迷幻盐与雷神之锤，高频闪电链横扫远近双形态。",
                "Abuse Rage Band and Hypnotic Salts to spam Mjollnir arcs and hex procs.",
                ["闪电特效", "双形态通用", "高难推荐"],
                ["Proc Storm", "Ranged/Melee", "High Diff"],
                "高难推荐", "High Diff",
                ["rage_band", "hypnotic_salts", "blade_dance", "kazurai_katana"],
                [
                    _s("item_maelstrom", "特效清波起手", "Lightning opener"),
                    _s("item_yasha", "移速平滑追击", "Fast pace"),
                    _s("item_hyperstone", "银月前置攻速", "Pure IAS ramp"),
                ],
                [
                    _a("item_dc_elven_tunic", "攻速闪避双修", "IAS + evasion"),
                    _a("item_dc_princes_knife", "高频变羊打断", "Hex proc control"),
                    _a("item_dc_ballista", "远程形态击退", "Ranged knockback"),
                ],
                [
                    _s("item_mjollnir", "高频闪电主武器", "Core proc weapon"),
                    _s("item_moon_shard", "攻速极限突破", "Max Fervor speed"),
                    _s("item_hydras_breath", "远程毒伤溅射", "Poison AoE spread"),
                    _s("item_harpoon", "粘住风筝精英", "Gap close + slow"),
                    _s("item_swift_blink", "迅速换目标砍", "Chase blink"),
                ],
                [
                    ("rage_band", "hypnotic_salts", "双专属攻速与控场同步拉满", "Signature speed + control duo"),
                    ("blade_dance", "kazurai_katana", "太刀暴击配流血融化精英", "Crit + bleed synergy"),
                ],
            ),
            _route(
                "scythe_bruiser_sustain",
                "镰刀半肉吸血流",
                "Scythe Bruiser Sustain",
                "利用艾兹尤格镰刀、虚无之矛与巨人之戒，低血狂战越打越硬。",
                "Low-HP berserker leaning on Dark Rift Scythe, Berserker's Blood, and Giant's Ring.",
                ["低血反打", "超强续航", "稳健通关"],
                ["Low-HP Fury", "Huge Sustain", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["dark_rift_scythe", "berserkers_blood", "old_pebble", "healing_hammer"],
                [
                    _s("item_sange", "状态抗性起步", "Status resist base"),
                    _s("item_lifesteal", "基础站撸吸血", "Early lifesteal"),
                    _s("item_power_treads", "力量敏捷切换", "Flexible treads"),
                ],
                [
                    _a("item_dc_giants_ring", "贴脸烫伤抗围", "STR burn ring"),
                    _a("item_slippers_of_the_abyss", "高速追击防拉扯", "Speed spike"),
                    _a("item_treads_of_ermacor", "三修肉度面板", "High stats"),
                ],
                [
                    _s("item_sange_and_yasha", "抗控移速兼顾", "Status resist core"),
                    _s("item_ristuls_devotion", "团队肉度光环", "Raid durability"),
                    _s("item_berserkers_sabatons", "极致残血爆发", "Low-HP tempo"),
                    _s("item_satanic", "关键残血回满", "Clutch heal"),
                    _s("item_wind_waker", "保命脱战吹风", "Emergency save"),
                ],
                [
                    ("dark_rift_scythe", "berserkers_blood", "镰刀配虚无之矛越残越猛", "Low-HP fury amplifies scythe"),
                    ("old_pebble", "healing_hammer", "石头眩晕配合完人之锤续航", "Control + team heal"),
                ],
            ),
        ],
        "hints": [
            _hint("trick_hatchets", "fervor_battle_cleave", "飞斧戏法是巨魔核心输出，狂战斧+大炮配五锋剑清场。", "Trick Hatchets shine with BFury, Daedalus, and Penta Sword.", ["item_dc_penta_edged_sword", "item_dc_paladin_sword"], ["item_bfury", "item_greater_crit"]),
            _hint("jaw_of_the_vile", "fervor_battle_cleave", "邪恶之颚配合狂热光速叠破防，打高难 Boss 必备。", "Stack Jaw shred at cap IAS to melt bosses.", ["item_dc_vindicators_axe", "item_dc_paladin_sword"], ["item_greater_crit", "item_satanic"]),
            _hint("eldwurms_heart", "fervor_battle_cleave", "斯莱瑞克之心大幅提升站桩 DPS，优先撒旦+冰眼。", "Eldwurm's Heart + Satanic make Troll an unkillable boss killer.", ["item_dc_paladin_sword", "item_dc_vindicators_axe"], ["item_satanic", "item_skadi"]),
            _hint("rage_band", "rage_lightning_proc", "狂暴乐队适合走雷锤银月特效流，远近双形态都爽。", "Run Rage Lightning Proc with Mjollnir & Moon Shard.", ["item_dc_elven_tunic", "item_dc_princes_knife"], ["item_mjollnir", "item_moon_shard"]),
        ],
    },
    "ursa": {
        "routes": [
            _route(
                "swipe_crit_shred",
                "怒意狂击秒Boss流",
                "Fury Swipes Boss Melt",
                "横行之爪+脏脏利爪+利爪撕碎者，配合激怒与大炮撕碎任何高难 Boss。",
                "Stack endless Fury Swipes with Rampage Paws, Dirty Claws, and Daedalus.",
                ["秒Boss之王", "狂击吸血", "难5+ 主推"],
                ["Boss Shred", "Swipe Sustain", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["rampage_paws", "dirty_claws", "sharp_shredders", "jaw_of_the_vile"],
                [
                    _s("item_bfury", "弥补清波短板", "Fixes wave clear"),
                    _s("item_lesser_crit", "狂击暴击前置", "Early crit base"),
                    _s("item_lifesteal", "单刷精英续航", "Early lifesteal"),
                ],
                [
                    _a("item_dc_paladin_sword", "狂击回血核心", "Core lifesteal amp"),
                    _a("item_dc_vindicators_axe", "超速叠层爆发", "Active IAS burst"),
                    _a("item_dc_penta_edged_sword", "近战射程+致残", "Melee reach + maim"),
                ],
                [
                    _s("item_greater_crit", "怒意暴击融化", "Core swipe crits"),
                    _s("item_satanic", "一口满血神装", "Instant full heal"),
                    _s("item_skadi", "减速限疗粘人", "Boss slow & shred"),
                    _s("item_black_king_bar", "无干扰贴脸挠", "Safe DPS window"),
                    _s("item_harpoon", "粘住高移速怪", "Gap close + slow"),
                    _s("item_swift_blink", "瞬切高威精英", "Explosive dive"),
                ],
                [
                    ("rampage_paws", "sharp_shredders", "双利爪专属让怒意叠层翻倍", "Signature claws stack swipes fast"),
                    ("dirty_claws", "jaw_of_the_vile", "脏爪破甲联动邪恶之颚融化 Boss", "Armor shred + Fury Swipes melt"),
                ],
            ),
            _route(
                "enrage_thorns_tank",
                "激怒反螺旋肉熊流",
                "Enrage Helix Tank",
                "靠反螺旋、魔霭面纱与巨人之戒补足拍拍最缺的 AOE 清波与坦度。",
                "Patch Ursa's wave-clear weakness with Counter Helix, Veil, and Giant's Ring.",
                ["AOE清波", "激怒硬抗", "稳健通关"],
                ["AoE Fix", "Enrage Tank", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["counter_helix", "veil_of_avernus", "kraken_shell", "bear_scouts_sash"],
                [
                    _s("item_sange", "叠满状态抗性", "Status resist base"),
                    _s("item_vanguard", "前期抗波格挡", "Wave tanking"),
                    _s("item_power_treads", "力量撑血过渡", "STR treads"),
                ],
                [
                    _a("item_dc_giants_ring", "贴脸火焰清波", "STR burn ring"),
                    _a("item_dc_spell_prism", "高频激怒减伤", "High Enrage uptime"),
                    _a("item_watchers_gaze", "石化防围杀", "AoE petrify peel"),
                ],
                [
                    _s("item_sange_and_yasha", "抗控移速拉满", "Status resist core"),
                    _s("item_ristuls_devotion", "团队肉度光环", "Squad durability"),
                    _s("item_berserkers_sabatons", "高移速近身", "Fast chase boots"),
                    _s("item_ultimate_scepter", "减CD解控大招", "Core Aghs Enrage"),
                    _s("item_aghanims_shard", "震击自带激怒", "Insane shard value"),
                ],
                [
                    ("counter_helix", "veil_of_avernus", "反螺旋配面纱补齐拍拍清怪", "Fixes wave clear while tanking"),
                    ("kraken_shell", "bear_scouts_sash", "鱼竿格挡配熊童军高容错", "Block + scout durability"),
                ],
            ),
            _route(
                "illusion_lightning_swarm",
                "幻象闪电分身流",
                "Juxtapose Lightning",
                "阿兹瑞斯长矛+雷神之锤+陆行太刀，高速分身与闪电链清爆全屏。",
                "Spawn rapid Juxtapose illusions and chain Mjollnir arcs with Katana bleeds.",
                ["幻象雷暴", "清波加快", "趣味高伤"],
                ["Illusion Storm", "Fast Clear", "Fun Off-Meta"],
                "高难推荐", "High Diff",
                ["juxtapose", "blade_dance", "kazurai_katana", "eldwurms_heart"],
                [
                    _s("item_maelstrom", "雷锤清波起手", "Lightning opener"),
                    _s("item_yasha", "移速攻速成长", "Tempo IAS"),
                    _s("item_lifesteal", "基础站撸吸血", "Early sustain"),
                ],
                [
                    _a("item_dc_elven_tunic", "攻速闪避双修", "IAS + dodge"),
                    _a("item_dc_princes_knife", "高频变羊控场", "Hex proc lock"),
                    _a("item_slippers_of_the_abyss", "高速切入追击", "Speed spike"),
                ],
                [
                    _s("item_mjollnir", "高频连锁雷暴", "Core proc weapon"),
                    _s("item_moon_shard", "极致叠层攻速", "Max swipe speed"),
                    _s("item_butterfly", "敏捷幻象极硬", "Evasion + IAS"),
                    _s("item_harpoon", "粘住高移速怪", "Gap close"),
                    _s("item_wind_waker", "危急吹风拉扯", "Emergency reset"),
                ],
                [
                    ("juxtapose", "eldwurms_heart", "分身群同步触发高额龙心特效", "Illusions multiply Heart procs"),
                    ("blade_dance", "kazurai_katana", "太刀暴击配合怒意撕裂精英", "Crit + bleed shred"),
                ],
            ),
        ],
        "hints": [
            _hint("rampage_paws", "swipe_crit_shred", "横行之爪让拍拍变身 Boss 绞肉机，必配狂战斧补清波。", "Rampage Paws melt bosses; add BFury for wave clear.", ["item_dc_paladin_sword", "item_dc_vindicators_axe"], ["item_bfury", "item_greater_crit"]),
            _hint("counter_helix", "enrage_thorns_tank", "反击螺旋补范围伤害，可搭配巨人之戒走前排。神杖效果以当局说明为准。", "Counter Helix adds wave clear. Try Giant's Ring for a frontline build and check the in-game Scepter description.", ["item_dc_giants_ring", "item_dc_spell_prism"], ["item_ultimate_scepter", "item_aghanims_shard"]),
            _hint("juxtapose", "illusion_lightning_swarm", "幻象长矛配合雷神之锤+银月，清波打 Boss 双兼顾。", "Pivot to Juxtapose Lightning with Mjollnir & Moon Shard.", ["item_dc_elven_tunic", "item_dc_vindicators_axe"], ["item_mjollnir", "item_moon_shard"]),
            _hint("jaw_of_the_vile", "swipe_crit_shred", "邪恶之颚配合超速怒意瞬间破甲，补撒旦+大炮稳通。", "Max shred at attack-speed cap with Satanic & Daedalus.", ["item_dc_paladin_sword", "item_dc_penta_edged_sword"], ["item_satanic", "item_greater_crit"]),
        ],
    },
    "venomancer": {
        "routes": [
            _route(
                "plague_ward_turret_zoo",
                "蛇棒信标毒海流",
                "Ward Beacon Swarm",
                "巢居之瓮+T0 基恩信标+冥灵书，满屏剧毒蛇棒和炮台无伤淹没怪潮。",
                "Flood arenas with Nesting Urn wards, T0 Beacons, and Necronomicon summons.",
                ["召唤海", "全屏铺场", "难5+ 主推"],
                ["Ward Army", "Screen Flood", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["deploy_turrets", "nesting_urn", "miasma_fang", "fatal_bonds"],
                [
                    _s("item_arcane_boots", "前期铺棒蓝量", "Early ward mana"),
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_aether_lens", "超远插棒距离", "Safe ward range"),
                ],
                [
                    _a("item_dc_spell_prism", "无限蛇棒炮台", "CDR for ward flood"),
                    _a("item_necronomicon_4", "召唤大军扩容", "Extra summon DPS"),
                    _a("item_dc_timeless_relic", "毒伤+减速延长", "Poison amp + slow"),
                ],
                [
                    _s("item_guardian_greaves", "团队抬血驱散", "Core team heal"),
                    _s("item_octarine_core", "全屏蛇棒永动", "Max ward uptime"),
                    _s("item_shivas_guard", "减疗减速聚怪", "Armor + AoE slow"),
                    _s("item_ultimate_scepter", "毒环被动质变", "Core Aghs upgrade"),
                    _s("item_bloodstone", "毒池法术吸血", "Wave tank sustain"),
                    _s("item_starforge", "后期全能升阶", "Late power spike"),
                ],
                [
                    ("deploy_turrets", "nesting_urn", "信标炮台配巢居瓮双倍召唤海", "Beacons + Urn flood the entire map"),
                    ("miasma_fang", "fatal_bonds", "瘴毒配地狱锁链全屏连环掉血", "Poison ticks echo via Fatal Bonds"),
                ],
            ),
            _route(
                "venom_aura_support",
                "剧毒光环控制流",
                "Venom Aura Control",
                "毒蛇挂坠+基本法则之线+全能圆环，靠光环、缚灵索和冰冻稳控全队。",
                "Team-first control using Serpent Locket, Tether, Purification, and Gleipnir.",
                ["团队光环", "控场辅助", "稳健通关"],
                ["Team Aura", "Control Support", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["serpent_locket", "tether", "purification", "frostbite_skull"],
                [
                    _s("item_rod_of_atos", "缚灵索前置", "Early root tool"),
                    _s("item_buckler", "前期护甲光环", "Armor aura"),
                    _s("item_force_staff", "保人风筝工具", "Save & kite"),
                ],
                [
                    _a("item_wand_of_the_brine", "气泡驱散救人", "Bubble dispel save"),
                    _a("item_dc_telescope", "超远插棒光环", "Cast range aura"),
                    _a("item_dc_vermillion_robe", "低血毒爆反打", "Low-HP poison nuke"),
                ],
                [
                    _s("item_dc_boots_of_bearing", "全队移速攻速", "Mobility aura boots"),
                    _s("item_gungir", "大范围缚灵", "AoE root zone"),
                    _s("item_caduceus", "光环疗效放大", "Aura amplifier"),
                    _s("item_wind_waker", "保命风筝吹风", "Clutch save"),
                    _s("item_aghanims_shard", "驱散毒炸神效", "High-value shard"),
                ],
                [
                    ("tether", "purification", "连线配洗礼稳保前排血线", "Tether + Purification keep team safe"),
                    ("serpent_locket", "frostbite_skull", "毒蛇减速叠加冰冻双重定身", "Slow + freeze lockdown chain"),
                ],
            ),
            _route(
                "gunner_poison_carry",
                "侧炮剧毒输出流",
                "Side Gunner Venom",
                "怨血腺体+侧翼机枪+圣斧，配合剧毒减速风筝远程持续输出。",
                "Hybrid right-click Veno mixing Spiteblood Gland, Side Gunner, and Hydra's Breath.",
                ["法物双修", "风筝输出", "趣味高伤"],
                ["Hybrid Carry", "Kite DPS", "High Burst"],
                "高难推荐", "High Diff",
                ["side_gunner", "spiteblood_gland", "arcane_bolt", "gorgons_gem"],
                [
                    _s("item_dragon_lance", "安全输出距离", "Range buffer"),
                    _s("item_witch_blade", "圣斧前置破防", "Builds into Parasma"),
                    _s("item_power_treads", "平滑属性攻速", "Balanced treads"),
                ],
                [
                    _a("item_dc_ballista", "击退保命+射程", "Range + knockback"),
                    _a("item_dc_trident", "全能三修面板", "Tri-stat carry spike"),
                    _a("item_dc_princes_knife", "周期变羊控精英", "Hex proc lock"),
                ],
                [
                    _s("item_devastator", "破魔抗毒伤神装", "Core magic shred"),
                    _s("item_hydras_breath", "毒伤溅射叠加", "Poison splash"),
                    _s("item_black_king_bar", "防突脸稳输出", "Safe fight window"),
                    _s("item_ultimate_scepter", "毒环被动拉满", "Aghs DPS boost"),
                    _s("item_starforge", "大后期终极件", "Ultra-late scaling"),
                ],
                [
                    ("spiteblood_gland", "side_gunner", "怨血腺体配机枪远程扫射毒伤", "Spread poison stacks off-screen"),
                    ("arcane_bolt", "gorgons_gem", "石化锁怪吃满天裔与蛇棒", "Petrify into ward focus"),
                ],
            ),
        ],
        "hints": [
            _hint("deploy_turrets", "plague_ward_turret_zoo", "T0 基恩信标配剧毒蛇棒简直天作之合！直奔法术棱镜。", "T0 Beacons + Plague Wards flood the screen! Rush Spell Prism.", ["item_dc_spell_prism", "item_necronomicon_4"], ["item_octarine_core", "item_shivas_guard"]),
            _hint("nesting_urn", "plague_ward_turret_zoo", "巢居之瓮让蛇棒数量质变，配冥灵书与玲珑心。", "Maximize ward flood with Necronomicon 4 & Octarine.", ["item_necronomicon_4", "item_dc_spell_prism"], ["item_octarine_core", "item_ultimate_scepter"]),
            _hint("fatal_bonds", "plague_ward_turret_zoo", "地狱锁链放大剧毒持续伤害，补永恒遗物清场极快。", "Timeless Relic + Fatal Bonds turn poison into screen wipe.", ["item_dc_timeless_relic", "item_dc_spell_prism"], ["item_bloodstone", "item_shivas_guard"]),
            _hint("side_gunner", "gunner_poison_carry", "侧翼机枪适合走法物双修流，补圣斧与弩炮风筝输出。", "Build Parasma & Ballista around Side Gunner procs.", ["item_dc_ballista", "item_dc_trident"], ["item_devastator", "item_hydras_breath"]),
        ],
    },
    "void_spirit": {
        "routes": [
            _route(
                "echo_astral_burst",
                "以太回响法爆流",
                "Echo Astral Burst",
                "以太回响+回荡手套+T0 尼西埃图腾，无缝异化太虚穿梭融化全场。",
                "Loop Dissimilate and Astral Step bursts with Aether Echoes, Gloves, and Totem.",
                ["法系刺客", "无缝位移", "难5+ 主推"],
                ["Spell Assassin", "Mobile Burst", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["aether_echoes", "reverberating_gloves", "nishai_totem", "caustic_finale"],
                [
                    _s("item_kaya", "强化法爆起步", "Early spell amp"),
                    _s("item_voodoo_mask", "法术吸血续航", "Spell lifesteal"),
                    _s("item_arcane_boots", "前期蓝量支撑", "Mana sustain"),
                ],
                [
                    _a("item_dc_spell_prism", "无缝异化穿梭", "Core combo CDR"),
                    _a("item_dc_timeless_relic", "拉扯延长+法强", "Spell & debuff amp"),
                    _a("item_dc_devils_will", "极限法爆上限", "Peak nuke ceiling"),
                ],
                [
                    _s("item_octarine_core", "技能永动穿梭", "Max mobility CDR"),
                    _s("item_crellas_crozier", "法伤极致放大", "Core spell amp"),
                    _s("item_bloodstone", "进场法术吸血", "Core wave sustain"),
                    _s("item_arcane_blink", "快放缩CD进出", "Fast combo blink"),
                    _s("item_ultimate_scepter", "沉默群体质变", "Core Aghs silence"),
                    _s("item_starforge", "后期全能升阶", "Ultra-late scaling"),
                ],
                [
                    ("aether_echoes", "reverberating_gloves", "双专属让紫猫每次进场双倍爆", "Dual echoes double combo DPS"),
                    ("nishai_totem", "caustic_finale", "T0图腾续航引爆王之钳连环炸", "T0 Totem sustains Caustic pops"),
                ],
            ),
            _route(
                "dimensional_crit_step",
                "太虚暴击一闪流",
                "Astral Crit Step",
                "跨维度之刃配大炮、圣斧与龙心，太虚一闪穿阵爆杀高难精英。",
                "Turn Astral Step into crit-lightning dashes with Dimensional Blade and Daedalus.",
                ["物理暴击", "穿阵斩杀", "高难推荐"],
                ["Phys Crit", "Dash Execute", "High Diff"],
                "高难推荐", "High Diff",
                ["dimensional_blade", "eldwurms_heart", "overload", "trample_hooves"],
                [
                    _s("item_lesser_crit", "一闪暴击起步", "Early Step crits"),
                    _s("item_maelstrom", "穿阵触发闪电", "Chain proc opener"),
                    _s("item_witch_blade", "圣斧前置破防", "Builds into Parasma"),
                ],
                [
                    _a("item_dc_vindicators_axe", "进场攻速爆发", "Active IAS burst"),
                    _a("item_dc_trident", "全能三修面板", "Tri-stat carry spike"),
                    _a("item_dc_paladin_sword", "回血续航保底", "Lifesteal sustain"),
                ],
                [
                    _s("item_greater_crit", "一闪暴击秒怪", "Core Step crits"),
                    _s("item_devastator", "破魔抗双修刀", "Magic-phys shred"),
                    _s("item_mjollnir", "高频连锁闪电", "Proc storm core"),
                    _s("item_satanic", "关键残血吸满", "Instant full heal"),
                    _s("item_black_king_bar", "防打断稳连招", "Safe combo window"),
                ],
                [
                    ("dimensional_blade", "eldwurms_heart", "维度之刃穿阵瞬间叠满龙心", "Dash hits stack Heart shred"),
                    ("overload", "trample_hooves", "高频施法触发闪电与踩踏", "Step + Overload zap packs"),
                ],
            ),
            _route(
                "rift_aid_bruiser",
                "裂隙急救法坦流",
                "Rift Aid Bruiser",
                "裂隙急救包+魔霭面纱+卫士胫甲，高护盾与高频驱散稳健通高难。",
                "Play durable bruiser Void Spirit with Rift Aid Kit, Veil, and team auras.",
                ["护盾续航", "团队功能", "稳健通关"],
                ["Shield Sustain", "Team Utility", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["rift_aid_kit", "veil_of_avernus", "frostbite_skull", "old_pebble"],
                [
                    _s("item_mekansm", "卫士胫甲前置", "Builds into Greaves"),
                    _s("item_rod_of_atos", "缚灵索前置", "Early root setup"),
                    _s("item_voodoo_mask", "补足法血续航", "Spell lifesteal"),
                ],
                [
                    _a("item_wand_of_the_brine", "气泡驱散救人", "Bubble dispel save"),
                    _a("item_dc_elven_tunic", "闪避攻速兼备", "Dodge + IAS"),
                    _a("item_dc_princes_knife", "穿阵附带变羊", "Hex proc control"),
                ],
                [
                    _s("item_guardian_greaves", "全队抬血驱散", "Squad heal/dispel"),
                    _s("item_gungir", "大范围缚灵", "AoE root combo"),
                    _s("item_wind_waker", "二段保命吹风", "Clutch save tool"),
                    _s("item_aghanims_shard", "双倍残影控场", "High-value shard"),
                    _s("item_butterfly", "高闪避抗普攻", "Late evasion tank"),
                ],
                [
                    ("rift_aid_kit", "veil_of_avernus", "急救包配面纱坦度护盾双修", "High shield uptime frontline"),
                    ("frostbite_skull", "old_pebble", "冰冻配石头稳定锁住精英", "Dual CC peel chain"),
                ],
            ),
        ],
        "hints": [
            _hint("nishai_totem", "echo_astral_burst", "T0 尼西埃图腾让紫猫进场又肉又炸，直奔法术棱镜+血精石。", "T0 Nishai Totem anchors Echo Burst; rush Spell Prism!", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_bloodstone", "item_octarine_core"]),
            _hint("aether_echoes", "echo_astral_burst", "以太回响大幅提升技能伤害，配克莱拉牧杖与神杖清场。", "Pair Aether Echoes with Crella's Crozier & Aghs.", ["item_dc_spell_prism", "item_dc_devils_will"], ["item_crellas_crozier", "item_ultimate_scepter"]),
            _hint("eldwurms_heart", "dimensional_crit_step", "龙心转太虚暴击一闪流，配圣斧与大炮刀刀爆发。", "Pivot to Astral Crit Step with Parasma & Daedalus.", ["item_dc_trident", "item_dc_vindicators_axe"], ["item_greater_crit", "item_devastator"]),
            _hint("caustic_finale", "echo_astral_burst", "王之钳补足紫猫清波爆炸，异化落地炸一片。", "Dissimilate triggers chain Caustic pops across waves.", ["item_dc_spell_prism", "item_dc_timeless_relic"], ["item_bloodstone", "item_crellas_crozier"]),
        ],
    },
    "windrunner": {
        "routes": [
            _route(
                "focus_glaive_storm",
                "集中月刃机枪流",
                "Focus Glaive Storm",
                "T0 银夜战刃+侧翼机枪+集中火力，风行化身全屏弹射雷暴机关枪。",
                "T0 Moon Glaive + Side Gunner turn Focus Fire into full-screen bouncing storms.",
                ["全屏弹射", "满速扫射", "难5+ 主推"],
                ["Bounce Storm", "Max-IAS Volley", "N5+ pick"],
                "难5+ 主推", "N5+ pick",
                ["moon_glaive", "side_gunner", "eldwurms_heart", "lightning_hands"],
                [
                    _s("item_maelstrom", "集中闪电核心", "Core early proc"),
                    _s("item_dragon_lance", "安全射程过渡", "Safe range opener"),
                    _s("item_lesser_crit", "集中暴击前置", "Early crit base"),
                ],
                [
                    _a("item_dc_ballista", "射程质变+击退", "Range + knockback"),
                    _a("item_dc_vindicators_axe", "全期高攻速", "Active IAS burst"),
                    _a("item_dc_apex", "终极全属性", "Peak late stats"),
                ],
                [
                    _s("item_mjollnir", "满速闪电链核", "Core proc weapon"),
                    _s("item_greater_crit", "弹射暴击清屏", "Core bounce crit"),
                    _s("item_satanic", "站桩一口满血", "Instant full heal"),
                    _s("item_monkey_king_bar", "无视闪避必中", "True Strike DPS"),
                    _s("item_hurricane_pike", "拉开身位防贴脸", "Self-peel range"),
                    _s("item_black_king_bar", "确保满额开火", "Safe Focus Fire"),
                ],
                [
                    ("moon_glaive", "side_gunner", "月刃配侧翼机枪集中火力全屏弹", "Focus Fire + Glaive + Gunner wipe"),
                    ("eldwurms_heart", "lightning_hands", "满攻速瞬间叠满龙心与雷电", "Max IAS stacks Heart & Lightning"),
                ],
            ),
            _route(
                "fletchette_prism_volley",
                "箭羽棱镜穿刺流",
                "Fletchette Prism Volley",
                "带刃箭羽+散射棱镜+巨兽之筋，强化强力击贯穿整排怪潮。",
                "Turn Powershot into wide, piercing volleys with Bladed Fletchettes & Prism.",
                ["贯穿箭雨", "远距爆发", "高难推荐"],
                ["Piercing Volley", "Long Burst", "High Diff"],
                "高难推荐", "High Diff",
                ["bladed_fletchettes", "scattering_prism", "behemoths_sinew", "overload"],
                [
                    _s("item_lesser_crit", "暴击强化箭雨", "Crit foundation"),
                    _s("item_yasha", "移速机动走位", "Tempo speed"),
                    _s("item_dragon_lance", "安全输出距离", "Safe positioning"),
                ],
                [
                    _a("item_dc_spell_prism", "无缝强力击+风步", "Max spell CDR"),
                    _a("item_dc_trident", "全能三修面板", "Tri-stat carry spike"),
                    _a("item_dc_princes_knife", "集中火力变羊", "Rapid hex control"),
                ],
                [
                    _s("item_octarine_core", "高频强力击", "Nonstop Powershot"),
                    _s("item_hydras_breath", "毒伤范围扩AOE", "Poison splash"),
                    _s("item_skadi", "减速限疗粘人", "Boss slow & anti-heal"),
                    _s("item_swift_blink", "快速拉开箭线", "Reposition blink"),
                    _s("item_starforge", "大后期终极件", "Ultra-late scaling"),
                ],
                [
                    ("bladed_fletchettes", "scattering_prism", "双专属强化强力击扇形覆盖", "Signature piercing fan volleys"),
                    ("behemoths_sinew", "overload", "巨兽蓄力配闪电帽连锁爆波", "Heavy shots trigger Overload arcs"),
                ],
            ),
            _route(
                "windrun_kite_shred",
                "晴风雷链风筝流",
                "Windrun Kite Shred",
                "晴风细绳+陆行太刀+地狱锁链，全程隐身风步拉开身位无伤磨死 Boss。",
                "Perma-Windrun kiting pairing Sunbreeze Twine, Katana bleeds, and Fatal Bonds.",
                ["无限风步", "隐身风筝", "稳健通关"],
                ["Perma-Windrun", "Safe Kiting", "Safe Clear"],
                "稳健通关", "Safe Clear",
                ["sunbreeze_twine", "kazurai_katana", "fatal_bonds", "caustic_finale"],
                [
                    _s("item_maelstrom", "清波核心起手", "Wave clear proc"),
                    _s("item_force_staff", "拉开距离工具", "Self-peel tool"),
                    _s("item_lifesteal", "基础站撸吸血", "Early sustain"),
                ],
                [
                    _a("item_dc_elven_tunic", "闪避攻速拉满", "IAS + dodge"),
                    _a("item_dc_trickster_cloak", "隐身双保险", "Stealth escape"),
                    _a("item_watchers_gaze", "防贴脸群体石化", "Anti-dive petrify"),
                ],
                [
                    _s("item_ultimate_scepter", "风步隐身质变", "Core Aghs stealth"),
                    _s("item_aghanims_shard", "强风推怪控场", "Gale Force peel"),
                    _s("item_wind_waker", "危急吹风拉扯", "Clutch save"),
                    _s("item_moon_shard", "补足极致攻速", "Late IAS spike"),
                    _s("item_black_king_bar", "保底输出窗口", "Safe fight"),
                ],
                [
                    ("sunbreeze_twine", "kazurai_katana", "晴风拉扯中叠满太刀流血", "Agile kiting stacks Katana bleed"),
                    ("fatal_bonds", "caustic_finale", "锁链配王之钳全屏引爆", "Linked Caustic blasts"),
                ],
            ),
        ],
        "hints": [
            _hint("moon_glaive", "focus_glaive_storm", "T0 银夜战刃配集中火力堪称清屏神器，直奔雷锤+大炮！", "T0 Moon Glaive breaks Focus Fire; rush Mjollnir & Daedalus!", ["item_dc_ballista", "item_dc_vindicators_axe"], ["item_mjollnir", "item_greater_crit"]),
            _hint("side_gunner", "focus_glaive_storm", "侧翼机枪与满攻速集中绝配，补弩炮与撒旦稳站桩。", "Layer Side Gunner with Ballista & Satanic.", ["item_dc_ballista", "item_dc_apex"], ["item_mjollnir", "item_satanic"]),
            _hint("scattering_prism", "fletchette_prism_volley", "散射棱镜走箭羽强力击流，补法术棱镜+玲珑心。", "Build Spell Prism & Octarine around Scattering Prism.", ["item_dc_spell_prism", "item_dc_trident"], ["item_octarine_core", "item_hydras_breath"]),
            _hint("fatal_bonds", "windrun_kite_shred", "地狱锁链放大风行单体火力为全屏 AOE，配雷锤清怪飞快。", "Fatal Bonds turn Focus Fire into team-wiping AoE.", ["item_dc_ballista", "item_dc_elven_tunic"], ["item_mjollnir", "item_ultimate_scepter"]),
        ],
    },
}


def _extract_joa0o_pair_map(jm: dict) -> dict[tuple[str, str], dict]:
    out: dict[tuple[str, str], dict] = {}
    for p in jm.get("top_pairs", []) or []:
        s1, s2 = p.get("s1", ""), p.get("s2", "")
        if s1 and s2:
            out[(s1, s2)] = p
            out[(s2, s1)] = p
    return out


def _pick_augments_for_route(
    key_souvenirs: list[str],
    souvenir_details: dict[str, dict],
) -> list[dict]:
    """Select up to 4 real bilingual augments tied to the route's key souvenirs."""
    out: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for sid in key_souvenirs:
        sd = souvenir_details.get(sid)
        if not sd:
            continue
        for aug in sd.get("augments", [])[:2]:
            key = (sid, aug.get("name", ""))
            if key in seen or not aug.get("name"):
                continue
            seen.add(key)
            entry: dict[str, Any] = {
                "souvenirId": sid,
                "name": aug["name"],
                "desc": aug.get("desc", ""),
            }
            if aug.get("nameEn"):
                entry["nameEn"] = aug["nameEn"]
            if aug.get("descEn"):
                entry["descEn"] = aug["descEn"]
            out.append(entry)
            if len(out) >= 4:
                return out
    return out


def build_hero_routes(
    slug: str,
    imb_hero: dict,
    jm: dict,
    antique_ids: set[str],
    item_ids: set[str],
    component_ids: set[str],
    souvenir_ids: set[str],
    souvenir_details: dict[str, dict],
) -> tuple[list[dict], dict[str, dict]]:
    """Build validated buildRoutes[] and souvenirHints{} for one hero."""
    if slug not in HERO_ROUTE_SPECS:
        raise KeyError(f"Missing curated route specs for hero {slug!r}")

    spec = HERO_ROUTE_SPECS[slug]
    hero_ant_pool = set(imb_hero.get("antiquePool", []))
    pair_map = _extract_joa0o_pair_map(jm)
    def check_slot(slot: dict, stage: str, r_id: str) -> dict:
        iid = slot["id"]
        kind = slot["kind"]
        if kind == "antique":
            if iid not in antique_ids:
                raise ValueError(f"[{r_id}/{stage}] Unknown antique ID: {iid}")
            if stage == "antiques" and iid not in hero_ant_pool:
                raise ValueError(
                    f"[{r_id}/{stage}] Antique {iid} NOT in {slug}'s antiquePool: {sorted(hero_ant_pool)}"
                )
        elif kind == "item":
            if iid not in item_ids:
                raise ValueError(f"[{r_id}/{stage}] Unknown item ID: {iid}")
        elif kind == "component":
            if iid not in component_ids:
                raise ValueError(f"[{r_id}/{stage}] Unknown component ID: {iid}")
        else:
            raise ValueError(f"[{r_id}/{stage}] Invalid slot kind: {kind}")
        return dict(slot)

    built_routes: list[dict] = []
    route_id_by_slug: dict[str, str] = {}

    for r in spec["routes"]:
        r_id = f"{slug}__{r['slug']}"
        route_id_by_slug[r["slug"]] = r_id

        key_sv = list(r["keySouvenirs"])
        for sid in key_sv:
            if sid not in souvenir_ids:
                raise ValueError(f"[{r_id}] Unknown keySouvenir ID: {sid}")

        early_slots = [check_slot(s, "early", r_id) for s in r["early"]]
        ant_slots = [check_slot(s, "antiques", r_id) for s in r["antiques"]]
        late_slots = [check_slot(s, "late", r_id) for s in r["late"]]

        if not (2 <= len(ant_slots) <= 4):
            raise ValueError(f"[{r_id}] stages.antiques must have 2-4 entries, got {len(ant_slots)}")
        if not (2 <= len(early_slots) <= 4):
            raise ValueError(f"[{r_id}] stages.early must have 2-4 entries, got {len(early_slots)}")
        if not (4 <= len(late_slots) <= 6):
            raise ValueError(f"[{r_id}] stages.late must have 4-6 entries, got {len(late_slots)}")

        best_combos: list[dict] = []
        for s1, s2, note_zh, note_en in r["combos"]:
            if s1 not in souvenir_ids or s2 not in souvenir_ids:
                raise ValueError(f"[{r_id}] Unknown combo souvenir ID: {s1}, {s2}")
            stat = pair_map.get((s1, s2))
            if stat:
                wr_txt = str(stat.get("wr", "")).strip()
                dmg_txt = str(stat.get("peak_dmg", "")).strip()
                extra_zh = " · ".join([x for x in [f"胜率 {wr_txt}" if wr_txt else "", f"峰值 {dmg_txt}" if dmg_txt else ""] if x])
                extra_en = " · ".join([x for x in [f"WR {wr_txt}" if wr_txt else "", f"Peak {dmg_txt}" if dmg_txt else ""] if x])
                n_zh = f"{note_zh}（{extra_zh}）" if extra_zh else note_zh
                n_en = f"{note_en} ({extra_en})" if extra_en else note_en
            else:
                n_zh = note_zh
                n_en = note_en
            best_combos.append({
                "pair": [s1, s2],
                "note": n_zh,
                "noteEn": n_en,
            })

        aug_priority = _pick_augments_for_route(key_sv, souvenir_details)

        built_routes.append({
            "id": r_id,
            "name": r["name"],
            "nameEn": r["nameEn"],
            "tagline": r["tagline"],
            "taglineEn": r["taglineEn"],
            "playstyleTags": list(r["playstyleTags"]),
            "playstyleTagsEn": list(r["playstyleTagsEn"]),
            "difficultyTag": r["difficultyTag"],
            "difficultyTagEn": r["difficultyTagEn"],
            "keySouvenirs": key_sv,
            "stages": {
                "early": early_slots,
                "antiques": ant_slots,
                "late": late_slots,
            },
            "augmentPriority": aug_priority,
            "bestCombos": best_combos,
        })

    # Build souvenirHints map
    hints_map: dict[str, dict] = {}
    for h in spec["hints"]:
        sid = h["souvenirId"]
        if sid not in souvenir_ids:
            raise ValueError(f"[{slug}/hint] Unknown souvenirId: {sid}")
        if h["routeSlug"] not in route_id_by_slug:
            raise ValueError(f"[{slug}/hint] Unknown routeSlug: {h['routeSlug']}")
        for aid in h["priorityAntiques"]:
            if aid not in antique_ids:
                raise ValueError(f"[{slug}/hint/{sid}] Unknown priorityAntique: {aid}")
            if aid not in hero_ant_pool:
                raise ValueError(f"[{slug}/hint/{sid}] priorityAntique {aid} NOT in {slug}'s antiquePool")
        for iid in h["priorityItems"]:
            if iid not in item_ids and iid not in antique_ids:
                raise ValueError(f"[{slug}/hint/{sid}] Unknown priorityItem: {iid}")
        hints_map[sid] = {
            "souvenirId": sid,
            "recommendedRouteId": route_id_by_slug[h["routeSlug"]],
            "summary": h["summary"],
            "summaryEn": h["summaryEn"],
            "priorityAntiques": list(h["priorityAntiques"]),
            "priorityItems": list(h["priorityItems"]),
        }

    return built_routes, hints_map
