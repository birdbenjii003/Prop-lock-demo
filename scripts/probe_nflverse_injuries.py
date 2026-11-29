"""Read-only source probe; no production writes or projection changes."""
import csv
import io
import os
import http.client
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone, timedelta
from urllib.request import urlopen
from hashlib import sha256

MAX_BYTES = 8_000_000
REQUIRED = {"season", "week", "team", "gsis_id", "full_name", "report_status", "practice_status"}
def audit(raw, season, week, now, published_at=None):
    reader = csv.DictReader(io.StringIO(raw))
    fields = set(reader.fieldnames or [])
    missing = REQUIRED - fields
    type_fields = fields & {"game_type", "season_type"}
    if missing or not type_fields:
        raise ValueError(f"Missing injury columns: {sorted(missing)}; season type fields: {sorted(type_fields)}; available: {sorted(fields)}")
    type_field = "game_type" if "game_type" in fields else "season_type"
    rows = [r for r in reader if r["season"] == str(season) and r["week"] == str(week) and r[type_field] == "REG" and all(r[k] == "REG" for k in type_fields)]
    dataset_current = (published_at is not None and published_at.tzinfo is not None and now - timedelta(days=4) <= published_at <= now)
    counts = Counter()
    teams = set()
    for r in rows:
        if not re.fullmatch(r"\d{2}-\d{7}", r["gsis_id"] or ""):
            counts["invalid_id"] += 1
            continue
        if "date_modified" not in fields:
            counts["individual_freshness_unknown"] += 1
        else:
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
    return {"season": season, "week": week, "rows": len(rows), "counts": dict(counts), "teams": sorted(teams), "dataset_current": dataset_current, "dataset_published_at": published_at.isoformat() if published_at else None, "schema": sorted(fields), "verification": "unverified", "projection_enabled": False}

def main():
    season, week = map(int, sys.argv[1:])
    if not 2009 <= season <= datetime.now(timezone.utc).year or not 1 <= week <= 18:
        raise ValueError("Invalid regular-season target")
    url = f"https://github.com/nflverse/nflverse-data/releases/download/injuries/injuries_{season}.csv"
    # Authenticate only the fixed GitHub API metadata endpoint, never asset downloads.
    # HTTPSConnection does not follow redirects, so credentials cannot follow them.
    headers = {"User-Agent": "Prop-Lock-source-audit", "Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = "Bearer " + token
    connection = http.client.HTTPSConnection("api.github.com", timeout=25)
    try:
        connection.request("GET", "/repos/nflverse/nflverse-data/releases/tags/injuries", headers=headers)
        response = connection.getresponse()
        if response.status != 200:
            raise RuntimeError(f"GitHub metadata HTTP {response.status}; source validation blocked; respect rate limit reset")
        metadata_raw = response.read(MAX_BYTES + 1)
    finally:
        connection.close()
    if len(metadata_raw) > MAX_BYTES:
        raise ValueError("Metadata exceeds byte budget")
    assets = [a for a in json.loads(metadata_raw)["assets"] if a["name"] == f"injuries_{season}.csv" and a["browser_download_url"] == url]
    if len(assets) != 1:
        raise ValueError("Cannot uniquely verify injury asset metadata")
    asset = assets[0]
    published_at = datetime.fromisoformat(asset["updated_at"].replace("Z", "+00:00"))
    with urlopen(url, timeout=25) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("Source exceeds byte budget")
    digest = asset.get("digest")
    if len(raw) != asset["size"] or (digest and digest != "sha256:" + sha256(raw).hexdigest()):
        raise ValueError("Downloaded asset does not match metadata")
    result = audit(raw.decode("utf-8-sig"), season, week, datetime.now(timezone.utc), published_at)
    print(json.dumps(result, indent=2))
    return 0 if result["dataset_current"] and result["counts"].get("candidate_rows", 0) else 1

if __name__ == "__main__":
    sys.exit(main())
