"""Read-only candidate mapping audit; current roster is not historical week evidence."""
import csv
import datetime as dt
import io
import json
import re
import sys
from collections import Counter, defaultdict
from urllib.request import urlopen
from audit_injury_crosswalk import name_key
from audit_live_roster_identity import collect

BASE = "https://github.com/nflverse/nflverse-data/releases/download/"
MAX_BYTES = 32_000_000

def download(path, required):
    with urlopen(BASE + path, timeout=25) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("CSV exceeds byte limit")
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    fields = set(reader.fieldnames or [])
    if not required <= fields:
        raise ValueError(f"Missing fields: {sorted(required-fields)}")
    return list(reader)

def audit(injuries, players, rosters, season, week):
    forward, reverse, roster = defaultdict(set), defaultdict(set), defaultdict(list)
    for p in players:
        g, e = p.get("gsis_id") or "", p.get("espn_id") or ""
        if re.fullmatch(r"\d{2}-\d{7}", g) and re.fullmatch(r"[1-9]\d*", e):
            forward[g].add(e)
            reverse[e].add(g)
    for r in rosters:
        roster[r["espn_id"]].append(r)
    counts = Counter()
    for i in injuries:
        if i.get("season") != str(season) or i.get("week") != str(week):
            continue
        types = [i[k] for k in ("game_type", "season_type") if k in i]
        if not types or any(t != "REG" for t in types):
            continue
        g = i.get("gsis_id") or ""
        ids = forward[g]
        if not re.fullmatch(r"\d{2}-\d{7}", g):
            status = "invalid_gsis"
        elif not ids:
            status = "missing_crosswalk"
        elif len(ids) != 1 or len(reverse[next(iter(ids))]) != 1:
            status = "crosswalk_conflict"
        else:
            matches = roster[next(iter(ids))]
            if len(matches) != 1:
                status = "missing_or_ambiguous_current_roster"
            elif i.get("team") != matches[0]["team"]:
                status = "team_mismatch"
            elif not name_key(i.get("full_name")) or name_key(i.get("full_name")) != name_key(matches[0]["full_name"]):
                status = "name_mismatch"
            else:
                status = "current_roster_candidate"
        counts[status] += 1
    return {"season": season, "week": week, "rows": sum(counts.values()), "counts": dict(counts),
            "historical_week_verified": False, "individual_freshness_verified": False,
            "projection_enabled": False}

def main():
    season, week = map(int, sys.argv[1:])
    if not 2009 <= season <= dt.datetime.now(dt.timezone.utc).year or not 1 <= week <= 18:
        raise ValueError("Invalid season/week")
    injuries = download(f"injuries/injuries_{season}.csv", {"gsis_id","full_name","team","season","week"})
    players = download("players/players.csv", {"gsis_id","espn_id"})
    roster = collect(dt.datetime.now(dt.timezone.utc))
    result = audit(injuries, players, roster["rows"], season, week)
    result["roster_coverage"] = roster["coverage"]
    print(json.dumps(result, indent=2))
    return 0 if result["counts"].get("current_roster_candidate", 0) else 1

if __name__ == "__main__":
    sys.exit(main())
