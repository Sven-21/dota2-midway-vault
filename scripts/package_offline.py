"""Create a reproducible, self-contained ZIP after the Vite IIFE build."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HTML = Path(__file__).resolve().parents[1] / "dist-single/dota2-midway-vault-offline.html"


def main() -> None:
    payload = HTML.read_bytes()
    if not payload or len(payload) > 2 * 1024 * 1024:
        raise ValueError("Offline HTML must be 1 byte to 2 MiB")
    target = HTML.with_suffix(".zip")
    entry = ZipInfo(HTML.name, (1980, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    with ZipFile(target, "w") as archive:
        archive.writestr(entry, payload, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(target) as archive:
        if archive.namelist() != [HTML.name] or archive.read(HTML.name) != payload:
            raise ValueError("ZIP verification failed")
    print(f"{target.name}  {target.stat().st_size:,} bytes  sha256 {sha256(target.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
