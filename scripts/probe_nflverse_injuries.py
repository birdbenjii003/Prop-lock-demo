"""Read-only source probe; no production writes or projection changes."""
import csv
import io
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone, timedelta
from urllib.request import urlopen

MAX_BYTES = 8_000_000
REQUIRED = {"season", "week", "team", "gsis_id", "full_name", "report_status", "practice_status", "date_modified"}
def audit(raw, season, week, now):
    reader = csv.DictReader(io.StringIO(raw))
    fields = set(reader.fieldnames or [])
    missing = REQUIRED - fields
    type_fields = fields & {"game_type", "season_type"}
    if missing or not type_fields:
        raise ValueError(f"Missing injury columns: {sorted(missing)}; season type fields: {sorted(type_fields)}; available: {sorted(fields)}")
    type_field = "game_type" if "game_type" in fields else "season_type"
    rows = [r for r in reader if r["season"] == str(season) and r["week"] == str(week) and r[type_field] == "REG" and all(r[k] == "REG" for k in type_fields)]
    counts = Counter()
    teams = set()
    for r in rows:
        if not re.fullmatch(r"\d{2}-\d{7}", r["gsis_id"] or ""):
            counts["invalid_id"] += 1
            continue
        try:
            stamp = datetime.fromisoformat(r["date_modified"].replace("Z", "+00:00"))
            if stamp.tzinfo is None:
                counts["unknown_timezone"] += 1
                continue
            if not now - timedelta(days=4) <= stamp <= now:
                counts["stale_or_future"] += 1
                continue
        except (ValueError, AttributeError):
            counts["invalid_timestamp"] += 1
            continue
        if not r["team"] or not r["full_name"] or not (r["report_status"] or r["practice_status"]):
            counts["missing_context"] += 1
            continue
        counts["candidate_rows"] += 1
        teams.add(r["team"])
    return {"season": season, "week": week, "rows": len(rows), "counts": dict(counts), "teams": sorted(teams), "schema": sorted(fields), "verification": "unverified", "projection_enabled": False}

def main():
    season, week = map(int, sys.argv[1:])
    if not 2009 <= season <= datetime.now(timezone.utc).year or not 1 <= week <= 18:
        raise ValueError("Invalid regular-season target")
    url = f"https://github.com/nflverse/nflverse-data/releases/download/injuries/injuries_{season}.csv"
    with urlopen(url, timeout=25) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("Source exceeds byte budget")
    result = audit(raw.decode("utf-8-sig"), season, week, datetime.now(timezone.utc))
    print(json.dumps(result, indent=2))
    return 0 if result["counts"].get("candidate_rows", 0) else 1

if __name__ == "__main__":
    sys.exit(main())
