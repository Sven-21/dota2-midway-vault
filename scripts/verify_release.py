"""Check both distributable builds without network access or third-party modules."""
from __future__ import annotations

import base64
import gzip
import hashlib
import html
import json
from pathlib import Path
import re
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "dist"
SINGLE = ROOT / "dist-single/dota2-midway-vault-offline.html"
INPUTS = json.loads((ROOT / "scripts/release-inputs.json").read_bytes())
VERSION = json.loads((ROOT / "package.json").read_bytes())["version"]


def check(value, message):
    if not value:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_versions():
    lock = json.loads((ROOT / "package-lock.json").read_bytes())
    check(VERSION == lock["version"] == lock["packages"][""]["version"], "Release version disagrees with lock")
    catalog = json.loads((ROOT / "data/catalog-lite.json").read_bytes())["meta"]["catalogVersion"]
    check(catalog.endswith("-v" + VERSION), "Catalog does not match release")
    for file in ("aliases.json", "item_id_map.json"):
        check(json.loads((ROOT / "data" / file).read_bytes())["version"] == catalog, "Stale " + file)


def check_web():
    check(WEB.is_dir() and not WEB.is_symlink() and not any(p.is_symlink() for p in WEB.rglob("*")),
          "Unexpected symlink in web output")
    manifest = json.loads((WEB / "offline-manifest.json").read_bytes())
    files = manifest["files"]
    check(manifest["ready"] and files, "Web build is incomplete")
    check(digest(json.dumps(files, ensure_ascii=False, separators=(",", ":")).encode()) == manifest["version"],
          "Invalid manifest version")
    actual = {p.relative_to(WEB).as_posix() for p in WEB.rglob("*") if p.is_file()}
    paths = {item["path"] for item in files}
    check(len(paths) == len(files) and paths == actual - {"offline-manifest.json"}, "Unexpected Web files")
    expected = set(INPUTS["public"]) | {"index.html", "credits.txt"}
    expected.update("data/" + name for name in INPUTS["data"])
    expected.update("probe/" + name for name in INPUTS["probe"])
    check(expected <= paths, "Missing approved public file")
    check(all(re.fullmatch(r"assets/[a-zA-Z0-9_-]+-[a-zA-Z0-9_-]{8}\.(?:js|css)", p)
              for p in paths - expected), "Unapproved extra web output")
    for name in INPUTS["data"]:
        check((WEB / "data" / name).read_bytes() == (ROOT / "data" / name).read_bytes(),
              "Web catalog differs from source")
    for name in INPUTS["public"]:
        if name != "sw.js":
            check((WEB / name).read_bytes() == (ROOT / "public" / name).read_bytes(), "Static asset differs from source")
    for item in files:
        key = item["path"]
        path = WEB / key
        check(re.fullmatch(r"(?:[\w@.-]+/)*[\w@.-]+", key) and not path.is_symlink()
              and WEB in path.resolve().parents, "Unsafe output path")
        check(path.suffix in {".html", ".js", ".json", ".css", ".svg", ".png", ".webp", ".webmanifest", ".txt"},
              f"Unexpected public file {key}")
        raw = path.read_bytes()
        check(len(raw) == item["size"] and digest(raw) == item["sha256"], f"Corrupt output {key}")
    check(manifest["deployment"] in (WEB / "sw.js").read_text(), "Worker points to another build")
    check((WEB / "probe/index.html").read_bytes() == (ROOT / "probe/index.html").read_bytes(), "Probe differs")
    for icon in json.loads((WEB / "manifest.webmanifest").read_text())["icons"]:
        check(icon["src"].removeprefix("./") in paths, "Missing Web app icon")
    entry = (WEB / "index.html").read_text()
    check("script-src 'self'" in html.unescape(entry) and "no-referrer" in entry, "Web policy missing")
    imports = re.findall(r'(?:src|href)="([^"]+)"', entry)
    check(all(src.startswith("./") and src[2:] in paths for src in imports), "Entry must work in a subdirectory")
    critical = {"index.html", "data/catalog-lite.json", "data/aliases.json"}
    critical.update(src[2:] for src in imports if src.endswith((".js", ".css")))
    check(any(path.endswith(".js") and VERSION in (WEB / path).read_text() for path in critical),
          "Web entry does not identify current version")
    core = sum(len(gzip.compress((WEB / path).read_bytes(), compresslevel=9, mtime=0)) for path in critical)
    check(core <= 120 * 1024, f"Core assets over 120 KiB gzip: {core}")
    print(f"Web  {len(actual)} files  {sum((WEB / p).stat().st_size for p in actual):,} bytes  core {core/1024:.2f} KiB gzip")
    print("Manifest", manifest["version"])


def check_offline():
    expected = {SINGLE.name, SINGLE.with_suffix(".zip").name, "SHA256SUMS.txt"}
    check(not SINGLE.parent.is_symlink() and all(p.name in expected and p.is_file() and not p.is_symlink()
                                                for p in SINGLE.parent.iterdir()), "Unapproved offline output")
    data = SINGLE.read_bytes()
    check(0 < len(data) <= 2 * 1024 * 1024, "Offline HTML exceeds 2 MiB")
    doc = data.decode()
    check("connect-src 'none'" in doc and "__MIDWAY_INLINE_BUNDLE__" in doc, "Missing offline policy or catalog")
    check(not re.search(r'<script\b[^>]*\bsrc=|<link\b[^>]*rel="(?:stylesheet|manifest|modulepreload)"|\bimport\s*\(', doc, re.I),
          "Offline file still depends on external chunks")
    programs = re.findall(r"<script>(.*?)</script>", doc, re.S | re.I)
    check(len(programs) == 2, "Unexpected inline program count")
    check(VERSION in programs[1], "Missing offline app version")
    header, bundle = programs[0].split(";window.__MIDWAY_INLINE_BUNDLE__={data:", 1)
    check(header.startswith("(()=>{const media="), "Unexpected inline media")
    media = json.loads(header.removeprefix("(()=>{const media="))
    plain, bundle = bundle.split(",dataGzip:", 1)
    zipped, sprites = bundle.split(",sprites:{", 1)
    catalog, compressed = json.loads(plain), json.loads(zipped)
    check(not (catalog.keys() & compressed.keys()) and catalog.keys() | compressed.keys() == INPUTS["data"].keys(),
          "Offline file contains unexpected catalog entries")
    for name, value in compressed.items():
        catalog[name] = json.loads(gzip.decompress(base64.b64decode(value, validate=True)))
    for name, value in catalog.items():
        check(value == json.loads((ROOT / "data" / name).read_bytes()), "Offline catalog differs from source")
    approved = {name for name in INPUTS["public"] if name.startswith("sprites/")}
    refs = re.findall(r'"(sprites/[a-zA-Z0-9_-]+\.webp)":media\[(\d+)\]', sprites)
    check(len(refs) == len(approved) and {name for name, _ in refs} == approved and
          {int(i) for _, i in refs} == set(range(len(media))), "Unexpected offline sprite table")
    for name, index in refs:
        encoded = base64.b64encode((ROOT / "public" / name).read_bytes()).decode()
        check(media[int(index)] == "data:image/webp;base64," + encoded, "Offline sprite differs from source")
    for program in programs:
        signature = base64.b64encode(hashlib.sha256(program.replace("\r\n", "\n").encode()).digest()).decode()
        check("'sha256-" + signature + "'" in doc, "Offline policy hash mismatch")
    for license_file in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
        terms = (ROOT / license_file).read_text().strip()
        check(terms in doc and terms in (WEB / "credits.txt").read_text(), "License not preserved")
    archive = SINGLE.with_suffix(".zip")
    with ZipFile(archive) as z:
        check(z.namelist() == [SINGLE.name] and z.read(SINGLE.name) == data, "Wrong file inside ZIP")
    hashes = "".join(f"{digest(p.read_bytes())}  {p.name}\n" for p in (SINGLE, archive))
    (SINGLE.parent / "SHA256SUMS.txt").write_text(hashes)
    print(f"Offline HTML {len(data):,} bytes  ZIP {archive.stat().st_size:,} bytes")
    print(hashes.rstrip())


if __name__ == "__main__":
    check_versions()
    check_web()
    check_offline()
