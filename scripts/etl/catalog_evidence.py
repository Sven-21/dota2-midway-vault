"""Resolve only records supported by the pinned activity files, without guessing IDs."""
from __future__ import annotations

import re


def unlock_rules(roster: str, blessings: str, heroes: list[dict]) -> dict[str, dict]:
    """Derive costs and story gates from event files, independently of share-code order."""
    names = re.findall(r'"npc_dota_hero_([a-z0-9_]+)"\s+"1"', roster)
    if len(set(names)) != len(names) or set(names) != {h["slug"] for h in heroes}:
        raise ValueError("Event roster differs from the catalog. Review the new snapshot.")
    section = re.search(r"\bm_vecHeroUnlocks\s*=\s*\[([^\]]+)\]", blessings)
    if not section:
        raise ValueError("Missing event unlock table")
    costs: dict[str, dict] = {}
    for row in re.findall(r"\{([^{}]+)\}", section[1]):
        hero = re.search(r'\bstrHero\s*=\s*"([a-z0-9_]+)"', row)
        cost = re.search(r"\bnCost\s*=\s*(\d+)\b", row)
        if not hero or not cost or hero[1] not in names or hero[1] in costs:
            raise ValueError("Unexpected hero unlock record")
        if set(re.findall(r"\b(bRequires\w+)\s*=", row)) - {"bRequiresAct2Chapter2"}:
            raise ValueError("Unreviewed story requirement")
        gated = bool(re.search(r"\bbRequiresAct2Chapter2\s*=\s*true\b", row))
        costs[hero[1]] = {"unlock": "story" if gated else "cogs", "unlockCost": int(cost[1])}
    if len(costs) != 22 or any(r["unlockCost"] != 100 for r in costs.values()):
        raise ValueError("Event unlock count or price changed. Review before publishing.")
    # No row means no listed cog price. If the community free list disagrees, make that visible.
    return {h["slug"]: costs.get(h["slug"], {"unlock": "free" if h.get("isFree") is True else "unlisted"})
            for h in heroes}


def _key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


def match_souvenir_affix(entry: dict, available: set[str], souvenirs: dict, affixes: dict) -> tuple[str, int] | None:
    """A skill and a souvenir can have the same name. Require one full, in-pool affix match."""
    source = _key(str(entry.get("source", "")))
    term = _key(str(entry.get("name", "")))
    if not source or not term:
        return None
    matches = []
    for sid in available:
        souvenir = souvenirs[sid]
        if entry.get("souvenir_id") and entry["souvenir_id"] != sid:
            continue
        if source not in {_key(souvenir["name"]), _key(sid.removeprefix("item_dark_carnival_relic_"))}:
            continue
        for index, aid in enumerate(souvenir.get("augmentIds", [])):
            aug = affixes[aid]
            if aug.get("pool") != "Souvenir" or aug.get("souvenirId") != sid:
                continue
            if source + term in {_key(aug["name"]), _key(aid.removeprefix("item_dark_carnival_affix_relic_"))}:
                matches.append((sid, index))
    return matches[0] if len(matches) == 1 else None


def fallback_affixes(hero: dict, candidates: list[dict], recommended: list[dict], souvenirs: dict,
                     affixes: dict, details: dict) -> tuple[list[dict], int]:
    """Use canonical bilingual descriptions for verified souvenirs only, never attribute a hero spell."""
    available = set(hero["souvenirPool"]) | set(hero["flexSouvenirPool"])
    chosen: dict[tuple[str, int], dict] = {}

    def add(sid: str, index: int) -> None:
        if sid not in available or index >= len(details[sid]["augments"]):
            raise ValueError(f"Invalid souvenir affix for {hero['slug']}: {sid}")
        aug = details[sid]["augments"][index]
        chosen[sid, index] = {"souvenirId": sid, **{k: aug[k] for k in ("name", "nameEn", "desc", "descEn")}}

    for entry in candidates:
        key = match_souvenir_affix(entry, available, souvenirs, affixes)
        if key:
            add(*key)
    verified = len(chosen)
    if not chosen:
        for recommendation in recommended[:4]:
            sid = recommendation["id"]
            for i in range(min(2, len(details[sid]["augments"]))):
                add(sid, i)
    return list(chosen.values())[:8], verified
