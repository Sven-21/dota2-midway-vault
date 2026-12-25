#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Download Valve CDN icons, draw custom brass-enamel emblems, pack WebP sprites,
and extract 16x16 radial-masked recognizer templates from our own souvenirs.webp.

Game images remain subject to the rights of their respective owners. See THIRD_PARTY_NOTICES.md.
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import io
import json
import math
import pathlib
import re
import urllib.request
from collections import defaultdict

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[2]
CACHE = ROOT / "scripts/etl/.cache"
ICON_CACHE = CACHE / "icons"
SPRITE_DIR = ROOT / "public/sprites"
DATA_DIR = ROOT / "data"

CDN_BASE = "https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react"

MAX_TOTAL_WEBP_BYTES = 450 * 1024  # 450 KiB hard budget

# Known Valve CDN icon overrides for DC custom items / out-of-pool souvenirs
ANTIQUE_CDN_OVERRIDE: dict[str, str] = {
    "item_dc_arcanists_armor": f"{CDN_BASE}/items/force_field.png",
    "item_necronomicon_4": f"{CDN_BASE}/items/demonicon.png",
    "item_dc_khanda": f"{CDN_BASE}/items/angels_demise.png",
    "item_dc_fairy_trinket": f"{CDN_BASE}/items/mysterious_hat.png",
}

OUT_OF_POOL_SOUVENIR_CDN: dict[str, str] = {
    "item_dark_carnival_relic_monkeys_paw": f"{CDN_BASE}/abilities/monkey_king_tree_dance.png",
    "item_dark_carnival_relic_riftshadow_crystal": f"{CDN_BASE}/abilities/arc_warden_tempest_double.png",
}


def draw_brass_enamel_emblem(item_id: str, size: int = 128) -> Image.Image:
    """Draw a high-contrast Dark Carnival brass enamel heraldic emblem tile."""
    # Deterministic rich enamel color schemes per custom item
    palettes = {
        "item_dc_vermillion_robe": ((148, 28, 34), (62, 12, 18), (235, 190, 108), "robe"),
        "item_dc_devils_will": ((112, 22, 76), (34, 8, 28), (242, 185, 92), "crown"),
        "item_dc_fairy_trinket": ((28, 120, 104), (10, 44, 42), (240, 212, 134), "star"),
        "item_dark_carnival_socket_tool_cleanse": ((36, 98, 138), (12, 34, 52), (226, 198, 128), "drop"),
        "item_dark_carnival_socket_tool_duplicate": ((96, 62, 148), (32, 18, 56), (236, 200, 118), "diamond"),
        "item_dark_carnival_socket_tool_extract": ((142, 84, 24), (50, 26, 8), (244, 208, 126), "prism"),
        "item_dark_carnival_socket_tool_upgrade": ((42, 124, 68), (14, 44, 24), (244, 212, 126), "chevron"),
    }
    if item_id in palettes:
        c_hi, c_lo, c_brass, motif = palettes[item_id]
    else:
        h = int(hashlib.sha256(item_id.encode()).hexdigest()[:6], 16)
        c_hi = (50 + (h % 90), 36 + ((h >> 8) % 80), 46 + ((h >> 16) % 90))
        c_lo = (max(8, c_hi[0] // 3), max(8, c_hi[1] // 3), max(10, c_hi[2] // 3))
        c_brass = (228, 192, 112)
        motif = ["diamond", "star", "crown", "prism"][h % 4]

    # Radial enamel background
    yy, xx = np.mgrid[0:size, 0:size]
    cx, cy = (size - 1) / 2.0, (size - 1) / 2.0
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (size * 0.72)
    r = np.clip(r, 0.0, 1.0)
    bg = np.zeros((size, size, 4), dtype=np.uint8)
    for ch in range(3):
        bg[:, :, ch] = np.clip(c_hi[ch] * (1.0 - r * 0.92) + c_lo[ch] * (r * 0.92), 0, 255).astype(np.uint8)
    bg[:, :, 3] = 255
    img = Image.fromarray(bg, mode="RGBA")
    draw = ImageDraw.Draw(img)

    # Double brass bezel frame
    draw.rectangle([3, 3, size - 4, size - 4], outline=(110, 82, 34, 255), width=4)
    draw.rectangle([7, 7, size - 8, size - 8], outline=c_brass + (255,), width=2)
    for px, py in [(12, 12), (size - 13, 12), (12, size - 13), (size - 13, size - 13)]:
        draw.ellipse([px - 4, py - 4, px + 4, py + 4], fill=c_brass + (255,))

    # Inner enamel ring
    pad = int(size * 0.16)
    draw.ellipse([pad, pad, size - pad, size - pad], outline=c_brass + (210,), width=2)

    # Motif silhouette with soft glow
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    m = size / 2.0
    s = size * 0.28
    if motif == "robe":
        pts = [(m, m - s * 1.1), (m + s * 0.75, m - s * 0.45), (m + s * 0.45, m - s * 0.15),
               (m + s * 0.72, m + s * 1.05), (m - s * 0.72, m + s * 1.05),
               (m - s * 0.45, m - s * 0.15), (m - s * 0.75, m - s * 0.45)]
        gd.polygon(pts, fill=c_brass + (245,))
        gd.polygon([(m, m - s * 0.55), (m + s * 0.22, m + s * 0.55), (m - s * 0.22, m + s * 0.55)], fill=c_hi + (255,))
    elif motif == "crown":
        pts = [(m - s * 0.85, m + s * 0.6), (m - s * 0.95, m - s * 0.35), (m - s * 0.38, m + s * 0.05),
               (m, m - s * 0.95), (m + s * 0.38, m + s * 0.05), (m + s * 0.95, m - s * 0.35),
               (m + s * 0.85, m + s * 0.6)]
        gd.polygon(pts, fill=c_brass + (248,))
        gd.ellipse([m - s * 0.22, m - s * 0.15, m + s * 0.22, m + s * 0.3], fill=(255, 96, 118, 255))
    elif motif == "star":
        pts = []
        for i in range(8):
            ang = i * math.pi / 4 - math.pi / 2
            rad = s * 1.02 if i % 2 == 0 else s * 0.36
            pts.append((m + math.cos(ang) * rad, m + math.sin(ang) * rad))
        gd.polygon(pts, fill=c_brass + (248,))
        gd.ellipse([m - s * 0.2, m - s * 0.2, m + s * 0.2, m + s * 0.2], fill=(255, 248, 210, 255))
    elif motif == "drop":
        gd.polygon([(m, m - s), (m + s * 0.65, m + s * 0.2), (m, m + s * 0.95), (m - s * 0.65, m + s * 0.2)], fill=c_brass + (245,))
    elif motif == "prism":
        gd.polygon([(m, m - s), (m + s * 0.85, m + s * 0.72), (m - s * 0.85, m + s * 0.72)], fill=c_brass + (245,))
    elif motif == "chevron":
        for dy in (-s * 0.38, s * 0.18):
            gd.polygon([(m, m - s * 0.45 + dy), (m + s * 0.72, m + s * 0.2 + dy),
                        (m + s * 0.52, m + s * 0.42 + dy), (m, m - s * 0.08 + dy),
                        (m - s * 0.52, m + s * 0.42 + dy), (m - s * 0.72, m + s * 0.2 + dy)], fill=c_brass + (248,))
    else:
        gd.polygon([(m, m - s), (m + s * 0.8, m), (m, m + s), (m - s * 0.8, m)], fill=c_brass + (248,))

    halo = glow.filter(ImageFilter.GaussianBlur(radius=4))
    img = Image.alpha_composite(img, halo)
    img = Image.alpha_composite(img, glow)
    return img.convert("RGB")


def url_to_cache_path(url: str) -> pathlib.Path:
    h = hashlib.sha1(url.encode()).hexdigest()[:16]
    ext = pathlib.Path(url.split("?")[0]).suffix or ".png"
    return ICON_CACHE / f"{h}{ext}"


def download_one(url: str) -> tuple[str, pathlib.Path | None]:
    p = url_to_cache_path(url)
    if p.exists() and p.stat().st_size > 200:
        return url, p
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "midway-vault-etl/1.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                data = r.read()
            if len(data) < 200:
                return url, None
            p.write_bytes(data)
            return url, p
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return url, None
            if attempt == 2:
                return url, None
        except Exception:
            if attempt == 2:
                return url, None
    return url, None


def center_crop_resize(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    img = img.convert("RGB")
    sw, sh = img.size
    target_ratio = target_w / target_h
    src_ratio = sw / sh
    if abs(src_ratio - target_ratio) > 0.08:
        if src_ratio > target_ratio:
            nw = int(sh * target_ratio)
            left = (sw - nw) // 2
            img = img.crop((left, 0, left + nw, sh))
        else:
            nh = int(sw / target_ratio)
            top = (sh - nh) // 2
            img = img.crop((0, top, sw, top + nh))
    return img.resize((target_w, target_h), Image.Resampling.LANCZOS)


def pack_sheet(
    sheet_name: str,
    keys: list[str],
    images: dict[str, Image.Image],
    cell_w: int,
    cell_h: int,
    cols: int,
    quality: int,
) -> tuple[dict, dict[str, dict], int]:
    rows = max(1, math.ceil(len(keys) / cols))
    canvas_w = cols * cell_w
    canvas_h = rows * cell_h
    canvas = Image.new("RGB", (canvas_w, canvas_h), (18, 16, 20))
    rects: dict[str, dict] = {}
    for idx, k in enumerate(keys):
        r, c = divmod(idx, cols)
        x, y = c * cell_w, r * cell_h
        im = center_crop_resize(images[k], cell_w, cell_h)
        canvas.paste(im, (x, y))
        rects[k] = {"sheet": sheet_name, "x": x, "y": y, "w": cell_w, "h": cell_h}

    out_path = SPRITE_DIR / f"{sheet_name}.webp"
    canvas.save(out_path, format="WEBP", quality=quality, method=6)
    size = out_path.stat().st_size
    meta = {
        "file": f"sprites/{sheet_name}.webp",
        "width": canvas_w,
        "height": canvas_h,
    }
    return meta, rects, size


def extract_recognizer_templates(
    souvenir_rects: dict[str, dict],
    dup_group_by_sid: dict[str, str],
) -> dict:
    """Build 16x16 radial-masked normalized RGB + luma templates from our own souvenirs.webp."""
    sheet_img = Image.open(SPRITE_DIR / "souvenirs.webp").convert("RGB")
    dim = 16
    yy, xx = np.mgrid[0:dim, 0:dim]
    cx, cy = (dim - 1) / 2.0, (dim - 1) / 2.0
    dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    mask = (dist <= dim * 0.48).astype(np.float32)  # radial mask

    entries = []
    for sid in sorted(souvenir_rects.keys()):
        rect = souvenir_rects[sid]
        crop = sheet_img.crop((rect["x"], rect["y"], rect["x"] + rect["w"], rect["y"] + rect["h"]))
        arr = np.asarray(crop.resize((dim, dim), Image.Resampling.BOX), dtype=np.float32) / 255.0

        # Saturation mean inside circular mask
        cmax = arr.max(axis=2)
        cmin = arr.min(axis=2)
        sat = np.where(cmax > 1e-4, (cmax - cmin) / np.maximum(cmax, 1e-4), 0.0)
        mean_sat = float((sat * mask).sum() / np.maximum(mask.sum(), 1.0))

        # Luminance normalized vector (zero mean, unit std, masked)
        luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        m_bool = mask > 0.5
        l_mean = float(luma[m_bool].mean())
        l_std = float(luma[m_bool].std()) + 1e-5
        l_norm = np.where(m_bool, (luma - l_mean) / l_std, 0.0)
        l_q = np.clip(np.round(l_norm * 42.0), -127, 127).astype(int).flatten().tolist()

        # RGB normalized vector (per-channel zero-mean/unit-std inside mask)
        rgb_norm = np.zeros_like(arr)
        for ch in range(3):
            vals = arr[:, :, ch]
            ch_mean = float(vals[m_bool].mean())
            ch_std = float(vals[m_bool].std()) + 1e-5
            rgb_norm[:, :, ch] = np.where(m_bool, (vals - ch_mean) / ch_std, 0.0)
        rgb_q = np.clip(np.round(rgb_norm * 42.0), -127, 127).astype(int).flatten().tolist()

        entry: dict = {
            "id": sid,
            "gridDim": 16,
            "rgbVec": rgb_q,
            "lumaVec": l_q,
            "meanSat": round(mean_sat, 4),
        }
        if sid in dup_group_by_sid:
            entry["duplicateGroup"] = dup_group_by_sid[sid]
        entries.append(entry)

    return {
        "version": "2026.12.25-v1",
        "templateSize": 16,
        "entries": entries,
    }


def main() -> None:
    ICON_CACHE.mkdir(parents=True, exist_ok=True)
    SPRITE_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    imb = json.loads((CACHE / "imbios_midway_data.json").read_text())

    # 1. Resolve icon URLs for all 4 groups
    hero_urls: dict[str, str] = {}
    for h in sorted(imb["heroes"], key=lambda x: x["slug"]):
        hero_urls[h["slug"]] = h.get("portraitUrl") or f"{CDN_BASE}/heroes/{h['slug']}.png"

    # Collect 31 antiques (25 pool + 6 low)
    low_ids = [
        "item_dc_enchanted_quiver", "item_dc_quickening_charm", "item_dc_vambrace",
        "item_pelt_of_the_old_wolf", "item_dc_fairy_trinket", "item_dc_keen_optic",
    ]
    antique_ids = sorted({x["id"] for x in imb["items"] if x.get("isAntique")} | set(low_ids))
    antique_urls: dict[str, str | None] = {}
    for aid in antique_ids:
        if aid in ANTIQUE_CDN_OVERRIDE:
            antique_urls[aid] = ANTIQUE_CDN_OVERRIDE[aid]
        elif aid in {"item_dc_devils_will", "item_dc_vermillion_robe"}:
            antique_urls[aid] = None  # bespoke brass enamel emblem
        else:
            clean = aid.replace("item_dc_", "").replace("item_", "")
            antique_urls[aid] = f"{CDN_BASE}/items/{clean}.png"

    # Collect 186 souvenirs (184 pool + 2 out-of-pool)
    souvenir_urls: dict[str, str] = {}
    for s in sorted(imb["souvenirs"], key=lambda x: x["id"]):
        souvenir_urls[s["id"]] = s["imgUrl"]
    for sid, u in OUT_OF_POOL_SOUVENIR_CDN.items():
        souvenir_urls[sid] = u

    # Detect duplicate icon URLs among souvenirs -> deduplicate sheet & mark duplicateGroup
    url_to_sids: dict[str, list[str]] = defaultdict(list)
    for sid, u in sorted(souvenir_urls.items()):
        url_to_sids[u].append(sid)
    dup_group_by_sid: dict[str, str] = {}
    for u, sids in sorted(url_to_sids.items()):
        if len(sids) > 1:
            gname = re.sub(r"[^a-z0-9_]", "_", pathlib.Path(u).stem.lower())
            for sid in sids:
                dup_group_by_sid[sid] = gname

    # Collect unique items & components referenced anywhere in recipes or hero item pools
    item_ids: set[str] = set()
    imb_items_by_id = {x["id"]: x for x in imb["items"]}
    for it in imb["items"]:
        if it["id"] not in antique_ids:
            item_ids.add(it["id"])
        for r in it.get("recipes", []):
            for c in r.get("components", []):
                if c not in antique_ids:
                    item_ids.add(c)
    for h in imb["heroes"]:
        for iid in h.get("itemPool", []):
            if iid not in antique_ids:
                item_ids.add(iid)

    # Include Valve base recipe icon key
    item_urls: dict[str, str | None] = {}
    for iid in sorted(item_ids):
        info = imb_items_by_id.get(iid)
        u = info.get("imgUrl") if info else None
        if u and u.startswith("http"):
            item_urls[iid] = u
        elif iid.startswith("item_dark_carnival_socket_tool_"):
            item_urls[iid] = None  # bespoke brass enamel emblem
        else:
            clean = iid.replace("item_dc_", "").replace("item_", "")
            item_urls[iid] = f"{CDN_BASE}/items/{clean}.png"
    item_urls["item_recipe"] = f"{CDN_BASE}/items/recipe.png"

    # 2. Download all unique URLs in parallel
    all_urls = sorted({u for u in list(hero_urls.values()) + list(antique_urls.values()) + list(souvenir_urls.values()) + list(item_urls.values()) if u})
    print(f"Downloading/verifying {len(all_urls)} unique Valve CDN icons...")
    url_to_path: dict[str, pathlib.Path | None] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        for url, path in pool.map(download_one, all_urls):
            url_to_path[url] = path

    ok_count = sum(1 for v in url_to_path.values() if v is not None)
    miss_urls = [u for u, v in url_to_path.items() if v is None]
    print(f"Icons fetched: {ok_count}/{len(all_urls)} ok, {len(miss_urls)} missing (will render brass enamel)")
    for u in miss_urls:
        print("  MISS:", u)

    # 3. Load PIL images (deduplicated by key)
    def load_icon(key: str, url: str | None, fallback_size: int = 128) -> tuple[Image.Image, bool]:
        if url and url_to_path.get(url):
            try:
                return Image.open(url_to_path[url]).convert("RGB"), False
            except Exception:
                pass
        return draw_brass_enamel_emblem(key, fallback_size), True

    hero_imgs: dict[str, Image.Image] = {}
    custom_emblems: list[str] = []
    for k, u in hero_urls.items():
        im, is_custom = load_icon(k, u)
        hero_imgs[k] = im
        if is_custom:
            custom_emblems.append(k)

    antique_imgs: dict[str, Image.Image] = {}
    for k, u in antique_urls.items():
        im, is_custom = load_icon(k, u)
        antique_imgs[k] = im
        if is_custom:
            custom_emblems.append(k)

    # Deduplicate souvenirs by URL!
    souvenir_unique_keys: list[str] = []
    souvenir_unique_imgs: dict[str, Image.Image] = {}
    url_to_rep_key: dict[str, str] = {}
    for sid, u in sorted(souvenir_urls.items()):
        if u in url_to_rep_key:
            continue
        rep_key = sid
        im, is_custom = load_icon(sid, u)
        url_to_rep_key[u] = rep_key
        souvenir_unique_keys.append(rep_key)
        souvenir_unique_imgs[rep_key] = im
        if is_custom:
            custom_emblems.append(sid)

    item_imgs: dict[str, Image.Image] = {}
    for k, u in item_urls.items():
        im, is_custom = load_icon(k, u)
        item_imgs[k] = im
        if is_custom:
            custom_emblems.append(k)

    # 4. Pack WebP sheets with automatic budget tuning (<= 450 KiB total)
    configs = [
        (80, 82, 76, 76, 96, 54, 64, 64, 56, 56, 52, 38),
        (74, 76, 68, 68, 80, 45, 56, 56, 48, 48, 44, 32),
        (68, 70, 62, 62, 76, 43, 52, 52, 44, 44, 40, 30),
        (62, 64, 56, 56, 72, 40, 48, 48, 40, 40, 38, 28),
    ]
    chosen = None
    for cfg in configs:
        qh, qa, qs, qi, hw, hh, aw, ah, sw, sh, iw, ih = cfg
        hm, h_rects, hs = pack_sheet("heroes", sorted(hero_imgs), hero_imgs, hw, hh, 8, qh)
        am, a_rects, as_ = pack_sheet("antiques", sorted(antique_imgs), antique_imgs, aw, ah, 8, qa)
        sm, s_unique_rects, ss = pack_sheet("souvenirs", souvenir_unique_keys, souvenir_unique_imgs, sw, sh, 14, qs)
        im_, i_rects, is_ = pack_sheet("items", sorted(item_imgs), item_imgs, iw, ih, 14, qi)
        total = hs + as_ + ss + is_
        print(f"Try cfg q=({qh},{qa},{qs},{qi}) cell=({hw}x{hh},{aw}x{ah},{sw}x{sh},{iw}x{ih}): "
              f"heroes={hs/1024:.1f}K antiques={as_/1024:.1f}K souvenirs={ss/1024:.1f}K items={is_/1024:.1f}K "
              f"TOTAL={total/1024:.1f} KiB")
        if total <= MAX_TOTAL_WEBP_BYTES:
            chosen = (hm, h_rects, hs, am, a_rects, as_, sm, s_unique_rects, ss, im_, i_rects, is_, total)
            break

    if not chosen:
        raise SystemExit(f"Failed to fit 4 WebP sprite sheets within {MAX_TOTAL_WEBP_BYTES} bytes!")

    hm, h_rects, hs, am, a_rects, as_, sm, s_unique_rects, ss, im_, i_rects, is_, total = chosen

    # Expand deduplicated souvenir rects back to all 186 souvenir IDs
    s_rects: dict[str, dict] = {}
    for sid, u in sorted(souvenir_urls.items()):
        rep = url_to_rep_key[u]
        s_rects[sid] = dict(s_unique_rects[rep])

    # 5. Extract 16x16 recognizer templates directly from our own souvenirs.webp
    templates = extract_recognizer_templates(s_rects, dup_group_by_sid)
    tpl_path = DATA_DIR / "recognizer_templates.json"
    tpl_path.write_text(json.dumps(templates, ensure_ascii=False, separators=(",", ":")))
    print(f"Wrote {tpl_path} ({tpl_path.stat().st_size / 1024:.1f} KiB, {len(templates['entries'])} entries, "
          f"{sum(1 for e in templates['entries'] if 'duplicateGroup' in e)} flagged in duplicate pairs)")

    manifest = {
        "sheets": {
            "heroes": hm,
            "antiques": am,
            "souvenirs": sm,
            "items": im_,
        },
        "sizesBytes": {
            "heroes": hs,
            "antiques": as_,
            "souvenirs": ss,
            "items": is_,
            "total": total,
        },
        "rects": {
            "heroes": h_rects,
            "antiques": a_rects,
            "souvenirs": s_rects,
            "items": i_rects,
        },
        "stats": {
            "totalUniqueUrls": len(all_urls),
            "downloadedUrls": ok_count,
            "uniqueSouvenirTiles": len(souvenir_unique_keys),
            "totalSouvenirsMapped": len(s_rects),
            "duplicateIconPairs": len({v for v in dup_group_by_sid.values()}),
            "customBrassEnamelIcons": sorted(set(custom_emblems)),
        },
    }
    manifest_path = ROOT / "scripts/etl/sprite_manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    print(f"Wrote {manifest_path} | Total 4 WebP = {total} bytes ({total/1024:.1f} KiB <= 450 KiB)")


if __name__ == "__main__":
    main()
