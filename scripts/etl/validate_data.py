#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Strict Stage 1 + v1.2 data & asset contract validator for DOTA 2 Midway Vault."""

from __future__ import annotations

import gzip
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
SPRITE_DIR = ROOT / "public/sprites"
PROBE_FILE = ROOT / "probe/index.html"

TAG_RE = re.compile(r"<[a-zA-Z/!][^>]*>")
CJK_RE = re.compile(r"[\u4e00-\u9fff]")

EXPECTED_ANTIQUE_COSTS = {
    "item_slippers_of_the_abyss": (5800, 1150),
    "item_dc_telescope": (5675, 0),
    "item_wand_of_the_brine": (5500, 600),
    "item_dc_paladin_sword": (4950, 1000),
    "item_dc_princes_knife": (4700, 750),
    "item_dc_keen_optic": (600, 200),
}


def scan_html(obj, path: str = "$") -> list[str]:
    errs: list[str] = []
    if isinstance(obj, str):
        for m in TAG_RE.findall(obj):
            errs.append(f"{path}: {m!r}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            errs.extend(scan_html(v, f"{path}[{i}]"))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            errs.extend(scan_html(v, f"{path}.{k}"))
    return errs


def check_rect(rect: dict, sheets: dict, label: str, errs: list[str]) -> None:
    sh = rect.get("sheet")
    if sh not in sheets:
        errs.append(f"{label}: unknown sheet {sh!r}")
        return
    meta = sheets[sh]
    x, y, w, h = rect.get("x", -1), rect.get("y", -1), rect.get("w", 0), rect.get("h", 0)
    if x < 0 or y < 0 or w <= 0 or h <= 0 or x + w > meta["width"] or y + h > meta["height"]:
        errs.append(f"{label}: rect out of bounds {rect} vs {meta}")


def main() -> int:
    errs: list[str] = []

    required = [
        DATA_DIR / "catalog-lite.json",
        DATA_DIR / "catalog-full.json",
        DATA_DIR / "aliases.json",
        DATA_DIR / "item_id_map.json",
        DATA_DIR / "source_manifest.json",
        DATA_DIR / "recognizer_templates.json",
        SPRITE_DIR / "heroes.webp",
        SPRITE_DIR / "antiques.webp",
        SPRITE_DIR / "souvenirs.webp",
        SPRITE_DIR / "items.webp",
        PROBE_FILE,
    ]
    for p in required:
        if not p.exists() or p.stat().st_size == 0:
            errs.append(f"MISSING FILE: {p}")
    if errs:
        for e in errs:
            print("FAIL:", e)
        return 1

    # 1. Size gates
    lite_raw = (DATA_DIR / "catalog-lite.json").read_bytes()
    lite_gz = gzip.compress(lite_raw, compresslevel=9)
    if len(lite_gz) > 35 * 1024:
        errs.append(f"catalog-lite.json gzip {len(lite_gz)} B > 35 KiB (35840 B)")

    sprite_total = 0
    for sn in ("heroes", "antiques", "souvenirs", "items"):
        sz = (SPRITE_DIR / f"{sn}.webp").stat().st_size
        sprite_total += sz
    if sprite_total > 450 * 1024:
        errs.append(f"Total 4 WebP sprites {sprite_total} B > 450 KiB (460800 B)")

    probe_sz = PROBE_FILE.stat().st_size
    if probe_sz >= 10 * 1024:
        errs.append(f"probe/index.html {probe_sz} B >= 10 KiB (10240 B)")

    # 2. Load JSON docs
    lite = json.loads(lite_raw)
    full = json.loads((DATA_DIR / "catalog-full.json").read_text())
    aliases = json.loads((DATA_DIR / "aliases.json").read_text())
    idmap = json.loads((DATA_DIR / "item_id_map.json").read_text())
    manifest = json.loads((DATA_DIR / "source_manifest.json").read_text())
    tpl = json.loads((DATA_DIR / "recognizer_templates.json").read_text())

    # 3. BitsetOrder strict lengths
    bo = lite.get("bitsetOrder", {})
    frozen = json.loads((ROOT / "scripts/etl/bitset-v1.json").read_text())
    if bo != frozen:
        errs.append("bitsetOrder differs from frozen v1 layout")
    lock = json.loads((ROOT / "scripts/etl/inputs.lock.json").read_text())
    for path, expected in lock["assetSha256"].items():
        if hashlib.sha256((ROOT / path).read_bytes()).hexdigest() != expected:
            errs.append(f"Unreviewed sprite/template change: {path}")
    expected_bo = {"paidHeroes": 22, "n5Heroes": 31, "achAntiques": 26, "poolSouvenirs": 184, "clearedHeroes": 31}
    if bo.get("version") != 1:
        errs.append(f"bitsetOrder.version != 1 ({bo.get('version')})")
    for k, want_len in expected_bo.items():
        arr = bo.get(k, [])
        if len(arr) != want_len:
            errs.append(f"bitsetOrder.{k} len={len(arr)} != {want_len}")
        if len(set(arr)) != len(arr):
            errs.append(f"bitsetOrder.{k} has duplicate entries")

    # 4. Entity counts & sprite rect bounds
    sheets = lite["sheets"]
    if len(lite["heroes"]) != 31:
        errs.append(f"heroes len={len(lite['heroes'])} != 31")
    if len(lite["antiques"]) != 31:
        errs.append(f"antiques len={len(lite['antiques'])} != 31")
    if len(lite["souvenirs"]) != 186:
        errs.append(f"souvenirs len={len(lite['souvenirs'])} != 186")
    in_pool = sum(1 for s in lite["souvenirs"] if s.get("inPool"))
    if in_pool != 184:
        errs.append(f"souvenirs inPool={in_pool} != 184")
    for h in lite["heroes"]:
        check_rect(h["sprite"], sheets, f"hero:{h['id']}", errs)
    for a in lite["antiques"]:
        check_rect(a["sprite"], sheets, f"antique:{a['id']}", errs)
    for s in lite["souvenirs"]:
        check_rect(s["sprite"], sheets, f"souvenir:{s['id']}", errs)
    for iid, it in full["items"].items():
        check_rect(it["sprite"], sheets, f"item:{iid}", errs)

    # Check the released catalog itself. This guard also runs in CI without a raw game cache.
    version = json.loads((ROOT / "package.json").read_text())["version"]
    observed = {full.get("catalogVersion"), lite["meta"].get("catalogVersion"), manifest.get("catalogVersion")}
    if len(observed) != 1 or not (manifest.get("catalogVersion") or "").endswith("-v" + version):
        errs.append("Catalog and package versions must move together")
    price_table = {h["id"] for h in lite["heroes"] if h.get("unlockCost") == 100}
    if price_table != set(bo["paidHeroes"]):
        errs.append("Review priced heroes and the frozen v1 layout before migrating any slots")
    if any((h["unlock"] in ("story", "cogs")) != (h["id"] in price_table) for h in lite["heroes"]):
        errs.append("Hero prices and unlock labels disagree")
    pools = {h["id"]: set(h["mainSouvenirs"]) | set(h["flexSouvenirs"]) for h in lite["heroes"]}
    if set(full["heroDetails"]) != pools.keys():
        errs.append("Hero detail IDs differ from the lite directory")
    for hid, detail in full["heroDetails"].items():
        pool = pools.get(hid, set())
        routes = detail.get("buildRoutes", [])
        links = [*detail["coreAugments"], *(aug for route in routes for aug in route["augmentPriority"])]
        for link in links:
            sid = link["souvenirId"]
            refs = full["souvenirDetails"].get(sid, {}).get("augments", [])
            if sid not in pool or not any(all(link.get(key) == row.get(key)
                                              for key in ("name", "nameEn", "desc", "descEn")) for row in refs):
                errs.append(f"Unverified souvenir affix for {hid}: {sid}")
        used = {rec["id"] for rec in detail["recommendedSouvenirs"]} | set(detail.get("souvenirHints", {}))
        for route in routes:
            used.update(route["keySouvenirs"])
            used.update(s for combo in route.get("bestCombos", []) for s in combo["pair"])
        if not used.issubset(pool):
            errs.append(f"Out-of-pool souvenir recommendation for {hid}")
    for sid, item in full["souvenirDetails"].items():
        if "AbilityCooldown" in item["summaryEn"] or any("AbilityCooldown" in p for p in item["descBlocksEn"]):
            errs.append(f"Unresolved cooldown in {sid}")

    # 5. Six P0 antique prices check
    ant_by_id = {a["id"]: a for a in lite["antiques"]}
    for aid, (want_tot, want_scr) in EXPECTED_ANTIQUE_COSTS.items():
        a = ant_by_id.get(aid)
        if not a:
            errs.append(f"Missing antique {aid}")
            continue
        if a["totalCost"] != want_tot or a["scrollCost"] != want_scr:
            errs.append(f"PRICE MISMATCH {aid}: got ({a['totalCost']}, {a['scrollCost']}) want ({want_tot}, {want_scr})")

    # 6. Notes & buildsInto completeness
    missing_notes = [aid for aid in ant_by_id if not full["antiqueDetails"].get(aid, {}).get("notes")]
    if missing_notes:
        errs.append(f"Antiques missing notes: {missing_notes}")
    builds_cnt = sum(1 for aid in ant_by_id if full["antiqueDetails"].get(aid, {}).get("buildsInto"))
    if builds_cnt < 6:
        errs.append(f"Expected >= 6 antiques with buildsInto, got {builds_cnt}")

    # 7. Zero HTML tags check across ALL data files
    html_errs = []
    for name, doc in [("catalog-lite", lite), ("catalog-full", full), ("aliases", aliases), ("item_id_map", idmap)]:
        html_errs.extend([f"{name}.{e}" for e in scan_html(doc)])
    if html_errs:
        errs.append(f"HTML TAG LEAKS ({len(html_errs)}): {html_errs[:5]}")

    # 8. item_id_map required verified mappings
    by_nid = idmap.get("byNumericId", {})
    if by_nid.get("13454", {}).get("internalName") != "item_dc_vindicators_axe":
        errs.append("item_id_map missing 13454 -> item_dc_vindicators_axe")
    if by_nid.get("12330", {}).get("internalName") != "item_slippers_of_the_abyss":
        errs.append("item_id_map missing 12330 -> item_slippers_of_the_abyss")
    brine = by_nid.get("940", {})
    if brine.get("internalName") != "item_wand_of_the_brine" or brine.get("kind") != "antique" or brine.get("countsForAchievement") is not True:
        errs.append(f"item_id_map bad entry for 940 item_wand_of_the_brine: {brine}")
    for k, v in by_nid.items():
        if v.get("internalName") in ant_by_id and v.get("kind") != "antique":
            errs.append(f"item_id_map {k} ({v.get('internalName')}) should have kind='antique'")

    # 9. aliases coverage
    if len(aliases.get("heroes", {})) != 31:
        errs.append(f"aliases.heroes len={len(aliases.get('heroes', {}))} != 31")
    if len(aliases.get("effects", {})) < 15:
        errs.append("aliases.effects too sparse")

    # 10. Strict cross-reference integrity check (0 dangling IDs!)
    souv_by_id = {s["id"]: s for s in lite["souvenirs"]}
    item_ids = set(full["items"].keys())
    comp_ids = set(full["components"].keys())
    dangling = []
    bad_antique_flags = []
    for hid, hd in full["heroDetails"].items():
        for it in hd["coreItems"] + hd["flexItems"]:
            iid = it["id"]
            if iid not in ant_by_id and iid not in item_ids:
                dangling.append(f"heroItem:{hid}:{iid}")
            want_ant = iid in ant_by_id
            if bool(it.get("isAntique")) != want_ant:
                bad_antique_flags.append(f"{hid}:{iid}:got={it.get('isAntique')}:want={want_ant}")
    if bad_antique_flags:
        errs.append(f"BAD isAntique FLAGS ({len(bad_antique_flags)}): {bad_antique_flags[:8]}")
    for hid, hd in full["heroDetails"].items():
        for rs in hd["recommendedSouvenirs"]:
            if rs["id"] not in souv_by_id:
                dangling.append(f"heroSouv:{hid}:{rs['id']}")
        for sc in hd["souvenirCombos"]:
            for sid in sc["pair"]:
                if sid not in souv_by_id:
                    dangling.append(f"heroCombo:{hid}:{sid}")
    for aid, ad in full["antiqueDetails"].items():
        for r in ad["recipes"]:
            for c in r["components"]:
                if c not in ant_by_id and c not in comp_ids:
                    dangling.append(f"antRecipe:{aid}:{c}")
        for bi in ad["buildsInto"]:
            if bi not in ant_by_id and bi not in item_ids:
                dangling.append(f"antBuildsInto:{aid}:{bi}")
    if dangling:
        errs.append(f"DANGLING CROSS-REFS ({len(dangling)}): {dangling[:8]}")

    # 11. recognizer_templates checks
    if tpl.get("templateSize") != 16 or len(tpl.get("entries", [])) != 186:
        errs.append(f"recognizer_templates bad header/count: size={tpl.get('templateSize')} len={len(tpl.get('entries', []))}")
    else:
        for e in tpl["entries"]:
            if len(e.get("rgbVec", [])) != 768 or len(e.get("lumaVec", [])) != 256:
                errs.append(f"Bad vector length in template {e.get('id')}")
                break
        dups = sum(1 for e in tpl["entries"] if e.get("duplicateGroup"))
        if dups < 40:
            errs.append(f"Expected >= 40 souvenirs in duplicate icon pairs, got {dups}")

    # 11. v1.2 hard gates: buildRoutes, souvenirHints, 100% zh coverage, 0 dangling IDs
    hero_ant_pools = {h["id"]: set(h.get("antiques", [])) for h in lite["heroes"]}
    total_routes = 0
    total_hints = 0
    total_augs_checked = 0
    heroes_with_routes = 0
    route_errs: list[str] = []
    for hid, hd in full["heroDetails"].items():
        routes = hd.get("buildRoutes", [])
        if len(routes) < 2:
            route_errs.append(f"{hid}: only {len(routes)} buildRoutes (want >= 2)")
        else:
            heroes_with_routes += 1
        route_ids = set()
        for r in routes:
            total_routes += 1
            rid = r.get("id", "")
            if rid in route_ids:
                route_errs.append(f"{hid}: duplicate route id {rid}")
            route_ids.add(rid)
            stages = r.get("stages", {})
            ant_stage = stages.get("antiques", [])
            early_stage = stages.get("early", [])
            late_stage = stages.get("late", [])
            if not (2 <= len(ant_stage) <= 4):
                route_errs.append(f"{rid}: stages.antiques len={len(ant_stage)} not in [2,4]")
            if not (2 <= len(early_stage) <= 4):
                route_errs.append(f"{rid}: stages.early len={len(early_stage)} not in [2,4]")
            if not (4 <= len(late_stage) <= 6):
                route_errs.append(f"{rid}: stages.late len={len(late_stage)} not in [4,6]")
            for sl in ant_stage:
                aid = sl.get("id", "")
                if sl.get("kind") != "antique" or aid not in ant_by_id:
                    route_errs.append(f"{rid}/antiques: invalid antique {sl}")
                elif aid not in hero_ant_pools.get(hid, set()):
                    route_errs.append(f"{rid}/antiques: {aid} NOT in {hid} antiquePool")
            for st_name, slots in (("early", early_stage), ("late", late_stage)):
                for sl in slots:
                    sid_i, skind = sl.get("id", ""), sl.get("kind", "")
                    if skind == "antique" and sid_i not in ant_by_id:
                        route_errs.append(f"{rid}/{st_name}: dangling antique {sid_i}")
                    elif skind == "item" and sid_i not in item_ids:
                        route_errs.append(f"{rid}/{st_name}: dangling item {sid_i}")
                    elif skind == "component" and sid_i not in comp_ids:
                        route_errs.append(f"{rid}/{st_name}: dangling component {sid_i}")
                    elif skind not in ("antique", "item", "component"):
                        route_errs.append(f"{rid}/{st_name}: bad kind {skind}")
            for ksv in r.get("keySouvenirs", []):
                if ksv not in souv_by_id:
                    route_errs.append(f"{rid}: dangling keySouvenir {ksv}")
            for ap in r.get("augmentPriority", []):
                if ap.get("souvenirId") not in souv_by_id:
                    route_errs.append(f"{rid}: dangling augmentPriority.souvenirId {ap.get('souvenirId')}")
            for bc in r.get("bestCombos", []):
                for p_id in bc.get("pair", []):
                    if p_id not in souv_by_id:
                        route_errs.append(f"{rid}: dangling bestCombo pair {p_id}")
        hints = hd.get("souvenirHints", {})
        for h_sid, h_obj in hints.items():
            total_hints += 1
            if h_sid not in souv_by_id:
                route_errs.append(f"{hid}/hint: dangling souvenirId {h_sid}")
            if h_obj.get("recommendedRouteId") not in route_ids:
                route_errs.append(f"{hid}/hint/{h_sid}: unknown recommendedRouteId {h_obj.get('recommendedRouteId')}")
            for pa in h_obj.get("priorityAntiques", []):
                if pa not in ant_by_id or pa not in hero_ant_pools.get(hid, set()):
                    route_errs.append(f"{hid}/hint/{h_sid}: bad priorityAntique {pa}")
            for pi in h_obj.get("priorityItems", []):
                if pi not in item_ids and pi not in ant_by_id:
                    route_errs.append(f"{hid}/hint/{h_sid}: dangling priorityItem {pi}")
    if route_errs:
        errs.append(f"V1.2 ROUTE ERRORS ({len(route_errs)}): {route_errs[:10]}")

    zh_ant_ok = 0
    for aid, ad in full["antiqueDetails"].items():
        if CJK_RE.search(ad.get("summary", "")) and ad.get("descBlocks") and CJK_RE.search(ad["descBlocks"][0]):
            zh_ant_ok += 1
        else:
            errs.append(f"V1.2 ZH MISSING antique:{aid}")
        if not ad.get("summaryEn") or not ad.get("descBlocksEn"):
            errs.append(f"V1.2 EN MISSING antique:{aid}")
    zh_sv_ok = 0
    zh_aug_miss = 0
    for sid, sd in full["souvenirDetails"].items():
        if CJK_RE.search(sd.get("summary", "")) and sd.get("descBlocks") and CJK_RE.search(sd["descBlocks"][0]):
            zh_sv_ok += 1
        else:
            errs.append(f"V1.2 ZH MISSING souvenir:{sid}")
        if not sd.get("summaryEn") or not sd.get("descBlocksEn"):
            errs.append(f"V1.2 EN MISSING souvenir:{sid}")
        for aug in sd.get("augments", []):
            total_augs_checked += 1
            if not CJK_RE.search(aug.get("name", "")) or not CJK_RE.search(aug.get("desc", "")):
                zh_aug_miss += 1
    if zh_aug_miss:
        errs.append(f"V1.2 ZH MISSING augments: {zh_aug_miss}/{total_augs_checked}")
    zh_item_ok = sum(
        1 for it in full["items"].values()
        if it.get("descBlocks") and CJK_RE.search(it["descBlocks"][0])
    )
    if zh_item_ok != len(full["items"]):
        errs.append(f"V1.2 ZH MISSING items: {zh_item_ok}/{len(full['items'])}")

    # 12. Check no stray references to miluantujian.com anywhere in data/ or probe/
    for p in list(DATA_DIR.glob("*.json")) + [PROBE_FILE]:
        txt = p.read_text(errors="ignore")
        if "miluantujian.com" in txt:
            errs.append(f"Forbidden domain miluantujian.com found in {p.name}")

    # Print summary report
    print(f"=== DOTA 2 MIDWAY VAULT v{version} VALIDATION ===")
    print(f"catalog-lite.json:   {len(lite_raw):>7} B raw | {len(lite_gz):>6} B ({len(lite_gz)/1024:.2f} KiB) gzip  [limit <= 35.00 KiB]")
    print(f"catalog-full.json:   {(DATA_DIR/'catalog-full.json').stat().st_size:>7} B raw")
    print(f"aliases.json:        {(DATA_DIR/'aliases.json').stat().st_size:>7} B raw")
    print(f"item_id_map.json:    {(DATA_DIR/'item_id_map.json').stat().st_size:>7} B raw ({len(by_numeric := by_nid)} IDs)")
    print(f"recognizer_tpl.json: {(DATA_DIR/'recognizer_templates.json').stat().st_size:>7} B raw ({len(tpl['entries'])} entries)")
    print(f"probe/index.html:    {probe_sz:>7} B raw ({probe_sz/1024:.2f} KiB)  [limit < 10.00 KiB]")
    print(f"Sprites (4 WebP):    {sprite_total:>7} B ({sprite_total/1024:.2f} KiB)  [limit <= 450.00 KiB]")
    for sn in ("heroes", "antiques", "souvenirs", "items"):
        sz = (SPRITE_DIR / f"{sn}.webp").stat().st_size
        print(f"  - {sn}.webp: {sz:>6} B ({sz/1024:.1f} KiB) [{sheets[sn]['width']}x{sheets[sn]['height']}]")
    print(f"Counts: heroes={len(lite['heroes'])} antiques={len(lite['antiques'])} (notes={len(lite['antiques'])-len(missing_notes)}/31, buildsInto={builds_cnt}) souvenirs={len(lite['souvenirs'])} (inPool={in_pool}, tiered={sum(1 for s in lite['souvenirs'] if 'tier' in s)})")
    print(f"v1.2 Routes: heroes={heroes_with_routes}/31 (>=2 routes), totalRoutes={total_routes}, souvenirHints={total_hints}, routeErrors={len(route_errs)}")
    print(f"v1.2 Zh Loc: antiques={zh_ant_ok}/31, souvenirs={zh_sv_ok}/186, augments={total_augs_checked-zh_aug_miss}/{total_augs_checked}, items={zh_item_ok}/{len(full['items'])}")
    print(f"Bitset: { {k: len(bo.get(k, [])) for k in expected_bo} }")
    print(f"HTML leaks: {len(html_errs)}")
    print(f"Price corrections verified: {len(manifest.get('antiquePriceCorrections', []))}/6")
    for pc in manifest.get("antiquePriceCorrections", []):
        print(f"  - {pc['id']} ({pc['name']}): {pc['legacyCost']} -> {pc['valveCost']} (delta {pc['delta']:+d}, scroll {pc['scrollCost']})")

    if errs:
        print("\nERRORS:")
        for e in errs:
            print("  FAIL:", e)
        return 1

    print(f"\nALL v{version} DATA & ASSET CHECKS PASSED ✓")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
