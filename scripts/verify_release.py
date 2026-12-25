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


def check(value, message):
    if not value:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_web():
    manifest = json.loads((WEB / "offline-manifest.json").read_bytes())
    files = manifest["files"]
    check(manifest["ready"] and files, "Web build is incomplete")
    check(digest(json.dumps(files, ensure_ascii=False, separators=(",", ":")).encode()) == manifest["version"],
          "Invalid manifest version")
    actual = {p.relative_to(WEB).as_posix() for p in WEB.rglob("*") if p.is_file()}
    paths = {item["path"] for item in files}
    check(len(paths) == len(files) and paths == actual - {"offline-manifest.json"}, "Unexpected Web files")
    check({"index.html", "probe/index.html", "credits.txt", "data/source_manifest.json",
           "manifest.webmanifest", "sw.js"}.issubset(paths), "Missing public entry")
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
    check(any(path.endswith(".js") for path in critical), "No Web entry")
    core = sum(len(gzip.compress((WEB / path).read_bytes(), compresslevel=9, mtime=0)) for path in critical)
    check(core <= 120 * 1024, f"Core assets over 120 KiB gzip: {core}")
    print(f"Web  {len(actual)} files  {sum((WEB / p).stat().st_size for p in actual):,} bytes  core {core/1024:.2f} KiB gzip")
    print("Manifest", manifest["version"])


def check_offline():
    data = SINGLE.read_bytes()
    check(0 < len(data) <= 2 * 1024 * 1024, "Offline HTML exceeds 2 MiB")
    doc = data.decode()
    check("connect-src 'none'" in doc and "__MIDWAY_INLINE_BUNDLE__" in doc, "Missing offline policy or catalog")
    check(not re.search(r'<script\b[^>]*\bsrc=|<link\b[^>]*rel="(?:stylesheet|manifest|modulepreload)"|\bimport\s*\(', doc, re.I),
          "Offline file still depends on external chunks")
    programs = re.findall(r"<script>(.*?)</script>", doc, re.S | re.I)
    check(len(programs) == 2, "Unexpected inline program count")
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
    check_web()
    check_offline()
