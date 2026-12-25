"""Inspect the Git index before sharing. Report categories only, never player data or addresses."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess


ROOT = Path(__file__).resolve().parents[1]
PRIVATE = re.compile(
    r"(?:^|/)(?:\.env(?:\..*)?|\.local|\.cache|node_modules|private|backups?|reports|dist(?:-single)?)(?:/|$)"
    r"|(?:^|/)docs/\d{6}_|(?:^|/)midway-vault-backup-|"
    r"\.(?:har|log|key|pem|p12|pfx|mobileprovision|sqlite\w*|db|tgz|zip|tar|bak|dmp|trace)$", re.I)
PROFILE_KEYS = {"ownedHeroes", "nickname", "profileId", "accountId32", "account_id", "steamId64",
                "steam_id", "match_id", "matchId", "personaname", "recentMatches"}
MARKERS = {
    "local path": re.compile(r"(?:/(?:Users|home|Volumes)/|[A-Za-z]:[/\\]Users[/\\])[^/\\\s]+[/\\]"),
    "private key": re.compile(r"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----"),
    "token": re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[a-zA-Z0-9_]{30,}|AKIA[A-Z0-9]{16})\b"),
    "personal email": re.compile(r"[\w.+-]+@(?:gmail|icloud|qq|163|126|outlook|hotmail|yahoo|foxmail)\.\w+", re.I),
    "collection link": re.compile(r"#c=[\w-]{54}(?![\w-])"),
}


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", "--no-optional-locks", *args], cwd=ROOT)


def has_profile(value) -> bool:
    if isinstance(value, dict):
        return bool(PROFILE_KEYS.intersection(value)) or any(has_profile(v) for v in value.values())
    return isinstance(value, list) and any(has_profile(v) for v in value)


def inspect(path: str, raw: bytes, reviewed: dict[str, str]) -> set[str]:
    if PRIVATE.search(path):
        return {"private file name"}
    suffix = PurePosixPath(path).suffix.lower()
    if suffix in {".webp", ".jpg", ".png", ".jpeg", ".svg", ".gif"}:
        return set() if reviewed.get(path) == hashlib.sha256(raw).hexdigest() else {"unreviewed image"}
    try:
        text = raw.decode()
    except UnicodeDecodeError:
        return {"unreviewed binary"}
    errors = {label for label, pattern in MARKERS.items() if pattern.search(text)}
    if suffix in {".json", ".webmanifest"} or text.lstrip().startswith(("{", "[")):
        try:
            if has_profile(json.loads(text)):
                errors.add("personal save or player record")
        except (ValueError, RecursionError):
            if suffix in {".json", ".webmanifest"}:
                errors.add("invalid JSON")
    return errors


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--maintainer", action="store_true", help="Also require a GitHub noreply author and committer")
    args = parser.parse_args()
    errors: set[str] = set()
    if args.maintainer:
        identities = [git("var", kind).decode().split(">", 1)[0] for kind in ("GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT")]
        if len(set(identities)) != 1 or not re.fullmatch(
                r"([A-Za-z0-9-]+) <(?:\d+\+)?\1@users\.noreply\.github\.com", identities[0], re.I):
            errors.add("check public author and committer aliases")
    reviewed = json.loads(git("show", ":scripts/release-inputs.json"))["reviewedImages"]
    reviewed.update(json.loads(git("show", ":scripts/etl/inputs.lock.json"))["assetSha256"])
    staged = git("ls-files", "--stage", "-z").split(b"\0")
    count = 0
    for item in staged:
        if not item:
            continue
        header, name = item.split(b"\t", 1)
        mode, oid, stage = header.decode().split()
        if mode not in {"100644", "100755"} or stage != "0":
            errors.add("symlink, submodule or unmerged input")
            continue
        count += 1
        errors.update(inspect(name.decode(), git("cat-file", "blob", oid), reviewed))
    if not count or errors:
        raise SystemExit("Review staged files before sharing: " + ", ".join(sorted(errors or {"empty index"})))
    print(f"Public index check passed ({count} files). Review the staged diff and image metadata separately.")


if __name__ == "__main__":
    main()
