#!/usr/bin/env python3
"""Export only verified NBA source metadata from a private, audited archive."""
import collections
import datetime as dt
import hashlib
import json
import pathlib
import re
import sys

SOURCE = "sportsdataverse/sportsdataverse-data"
TAGS = {"box": ("espn_nba_player_boxscores", "player_box"), "schedule": ("espn_nba_schedules", "nba_schedule")}


def proof(archive, log, as_of):
    data = json.loads(archive)
    if data.get("schemaVersion") != 1 or data.get("source") != "SPORTSDATAVERSE_ESPN_NBA_PRIVATE":
        raise ValueError("NBA_ARCHIVE_IDENTITY")
    coverage = data["coverage"]
    if [c["season"] for c in coverage] != [2026, 2027] or set(data["assets"]) != {"2026", "2027"}:
        raise ValueError("NBA_SEASON_SCOPE")
    if len(data["rows"]) != sum(c["rows"] for c in coverage):
        raise ValueError("NBA_ROW_COUNT_MISMATCH")
    for c in coverage:
        n = c["completedScheduleGames"]
        if (c["teams"] != 30 or c["gamesWithRows"] < .98 * n or c["gamesWithRows"] > n
                or c["rows"] < 16 * n or (c["season"] == 2026 and n != 1230)
                or (c["season"] == 2027 and not 300 <= n <= 1230)):
            raise ValueError("NBA_COVERAGE_GATE")
    last = dt.date.fromisoformat(coverage[-1]["lastDate"])
    if not 0 <= (as_of - last).days <= 3:
        raise ValueError("NBA_SOURCE_STALE_OR_FUTURE")
    def marker(name):
        lines = [l[len(name)+1:] for l in log.splitlines() if l.startswith(name+" ")]
        if len(lines) != 1:
            raise ValueError("NBA_AUDIT_MARKER_MISSING_OR_DUPLICATE")
        return json.loads(lines[0])
    audit = marker("NBA_SDV_RESEARCH_AUDIT")
    brain = marker("NBA_SDV_PRIVATE_BRAIN_PASS")
    if (audit["status"] != "RETAINED_BOUNDED_INTEGRATION_PASS" or len(audit["statCategories"]) != 11
            or audit["individualReports"] != 33 or brain != {"verified": 3, "requests": 0,
                    "publicRetention": False, "predictionsEnabled": False}):
        raise ValueError("NBA_RESEARCH_GATE")
    assets = {}
    for season in (2026, 2027):
        entries = data["assets"][str(season)]
        if set(entries) != set(TAGS):
            raise ValueError("NBA_ASSET_SCOPE")
        for kind, (tag, prefix) in TAGS.items():
            a = entries[kind]
            name = f"{prefix}_{season}.csv"
            url = f"https://github.com/{SOURCE}/releases/download/{tag}/{name}"
            if (a["url"] != url or not re.fullmatch(r"[0-9a-f]{64}", a["sha256"])
                    or type(a["size"]) is not int or not 0 < a["size"] <= 30_000_000):
                raise ValueError("NBA_ASSET_IDENTITY_OR_DIGEST")
            assets[name] = {k: a[k] for k in ("sha256", "size", "updatedAt")}
    return {"schemaVersion": 1, "source": data["source"], "validatedDate": as_of.isoformat(),
            "normalizedSha256": hashlib.sha256(archive).hexdigest(), "assets": assets,
            "coverage": coverage, "statCategories": len(audit["statCategories"]),
            "individualReports": audit["individualReports"], "methodParitySelections": brain["verified"],
            "paidRequests": 0, "promotionAllowed": False}



def previous_snapshot(archive, pin):
    data = json.loads(archive)
    previous = dict(data)
    old_assets, old_rows = {}, []
    for c in pin["coverage"]:
        season = c["season"]
        old_assets[str(season)] = {}
        for kind, (tag, prefix) in TAGS.items():
            name = f"{prefix}_{season}.csv"
            a = pin["assets"][name]
            old_assets[str(season)][kind] = {
                "url": f"https://github.com/{SOURCE}/releases/download/{tag}/{name}",
                "size": a["size"], "sha256": a["sha256"], "updatedAt": a["updatedAt"]}
        lower = f"{season-1}-10-01"
        rows = [r for r in data["rows"] if lower <= r["date"] <= c["lastDate"]]
        if len(rows) != c["rows"] or len({r["gameId"] for r in rows}) != c["gamesWithRows"]:
            raise ValueError("NBA_PREVIOUS_COVERAGE_CHANGED")
        old_rows.extend(rows)
    previous["assets"], previous["coverage"], previous["rows"] = old_assets, pin["coverage"], old_rows
    def digest(obj):
        return hashlib.sha256(json.dumps(obj, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode("utf-8")).hexdigest()
    expected = pin["normalizedSha256"]
    sha = digest(previous)
    matched_order = "SOURCE_ORDER" if sha == expected else None
    original_sha = sha
    # The completed season's unchanged published bytes fix its row order.
    # Only try well-defined release sorting patterns for the changed season.
    old_season = [r for r in old_rows if r["date"] < "2026-10-01"]
    current_season = [r for r in old_rows if r["date"] >= "2026-10-01"]
    groups = collections.OrderedDict()
    for r in current_season:
        groups.setdefault(r["gameId"], []).append(r)
    orders = {
        "GAME_ID_ASC": lambda a: sorted(a, key=lambda r: int(r["gameId"])),
        "GAME_ID_DESC": lambda a: sorted(a, key=lambda r: -int(r["gameId"])),
        "DATE_ASC_GAME_ASC": lambda a: sorted(a, key=lambda r: (r["date"], int(r["gameId"]))),
        "DATE_DESC_GAME_ASC": lambda a: sorted(a, key=lambda r: (-dt.date.fromisoformat(r["date"]).toordinal(), int(r["gameId"]))),
        "DATE_ASC_GAME_DESC": lambda a: sorted(a, key=lambda r: (r["date"], -int(r["gameId"]))),
        "DATE_DESC_GAME_DESC": lambda a: sorted(a, key=lambda r: (-dt.date.fromisoformat(r["date"]).toordinal(), -int(r["gameId"]))),
        "GAME_PLAYER_ASC": lambda a: sorted(a, key=lambda r: (int(r["gameId"]), int(r["playerId"]))),
        "DATE_GAME_PLAYER_ASC": lambda a: sorted(a, key=lambda r: (r["date"], int(r["gameId"]), int(r["playerId"]))),
        "GAME_TEAM_PLAYER_ASC": lambda a: sorted(a, key=lambda r: (int(r["gameId"]), r["team"], int(r["playerId"]))),
        "DATE_ASC_STABLE": lambda a: sorted(a, key=lambda r: r["date"]),
        "DATE_DESC_STABLE": lambda a: sorted(a, key=lambda r: r["date"], reverse=True),
        "REVERSED_GAME_GROUPS": lambda a: [r for g in reversed(list(groups.values())) for r in g]
    }
    for label, order in orders.items():
        if matched_order:
            break
        previous["rows"] = old_season + order(current_season)
        if digest(previous) == expected:
            sha, matched_order = expected, label
    unchanged_assets = []
    for season in (2026, 2027):
        for kind, (_, prefix) in TAGS.items():
            name = f"{prefix}_{season}.csv"
            if data["assets"][str(season)][kind]["sha256"] == pin["assets"][name]["sha256"]:
                unchanged_assets.append(name)
    print("NBA_CONTINUITY_DIAGNOSTIC " + json.dumps({
        "expectedSha256": expected, "sourceOrderSha256": original_sha,
        "matchedOrder": matched_order, "priorRows": len(old_rows),
        "priorGames": len({r["gameId"] for r in old_rows}),
        "unchangedAssets": unchanged_assets, "candidateDate": data["coverage"][-1]["lastDate"],
        "orderingVariants": len(orders), "promotionAllowed": False}), flush=True)
    if not matched_order:
        raise ValueError("NBA_PREVIOUS_NORMALIZED_ARCHIVE_CHANGED")
    if len(data["rows"]) < len(old_rows):
        raise ValueError("NBA_CURRENT_ROWS_REGRESSION")
    old_keys = {(r["playerId"], r["gameId"]) for r in old_rows}
    new_rows = [r for r in data["rows"] if (r["playerId"], r["gameId"]) not in old_keys]
    old_games = {r["gameId"] for r in old_rows}
    new_games = {r["gameId"] for r in new_rows}
    if new_games & old_games:
        raise ValueError("NBA_UNREVIEWED_PRIOR_GAME_ADDITION")
    return {"previousSnapshotExact": True, "previousNormalizedSha256": sha, "matchedOrder": matched_order,
            "priorRows": len(old_rows), "priorGames": len(old_games),
            "newRows": len(new_rows), "newGames": len(new_games)}

def main():
    archive = pathlib.Path(sys.argv[1])
    if not archive.is_file() or archive.stat().st_size >= 50_000_000:
        raise ValueError("NBA_PRIVATE_ARCHIVE_SIZE")
    raw = archive.read_bytes()
    report = proof(raw, pathlib.Path(sys.argv[2]).read_text(), dt.datetime.now(dt.timezone.utc).date())
    root = pathlib.Path(__file__).resolve().parents[1]
    manifest = json.loads((root / 'data/source-refresh-watch-v1.json').read_text())
    pin_path = manifest['baselineEvidence']['NBA']
    if not re.fullmatch(r'data/nba/current-private-[a-zA-Z0-9-]+-pin\.json', pin_path):
        raise ValueError('NBA_PREVIOUS_PIN_PATH')
    pin = json.loads((root / pin_path).read_text())
    print('NBA_CURRENT_SOURCE_ONLY_PASS ' + json.dumps(report, separators=(',', ':')), flush=True)
    report.update(previous_snapshot(raw, pin))
    print("NBA_VERIFIED_REFRESH_BASELINE " + json.dumps(report, separators=(",", ":")))


if __name__ == "__main__":
    main()
