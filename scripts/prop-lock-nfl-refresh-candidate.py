#!/usr/bin/env python3
"""Check a changed public NFL publication against the previous complete-week pin."""
import csv
import datetime as dt
import hashlib
import importlib.util
import io
import json
import os
import re
import pathlib
import sys
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("weekly", ROOT / "scripts/collect-nfl-current-weekly.py")
weekly = importlib.util.module_from_spec(spec)
spec.loader.exec_module(weekly)
PIN = ROOT / "data/nfl/current-private-20261227-pin.json"


def cache_bypass_transport():
    original = weekly.get
    run = os.environ.get("GITHUB_RUN_ID", "local") + "-" + os.environ.get("GITHUB_RUN_ATTEMPT", "1")
    if not re.fullmatch(r"[a-zA-Z0-9-]+", run):
        raise ValueError("INVALID_RUN_ID")
    def get(url, limit, metadata=False):
        # For the race-prone schedule download only, bypass stale CDN objects.
        # The acquired bytes must still match the exact release metadata SHA/size.
        if not metadata and url == "https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv":
            url += "?download=1&prop_lock_refresh=" + run
        return original(url, limit, metadata)
    weekly.get = get


def serialize(rows):
    f = io.StringIO(newline="")
    w = csv.DictWriter(f, fieldnames=weekly.FIELDS, lineterminator="\n")
    w.writeheader()
    w.writerows(rows)
    return f.getvalue().encode("utf-8")


def verify_previous(old, before, previous, pin):
    for k in ("latestCompleteWeek", "games", "rows", "teams", "players", "lastDate"):
        if previous[k] != pin["current"][k]:
            raise ValueError("PREVIOUS_COVERAGE_CHANGED:" + k)
    if len(old) + len(before) != pin["combinedRawRows"]:
        raise ValueError("PREVIOUS_ROW_COUNT_CHANGED")
    if hashlib.sha256(serialize(old + before)).hexdigest() != pin["combinedSha256"]:
        raise ValueError("PREVIOUS_NORMALIZED_BYTES_CHANGED")


def main(oldfile, out):
    pin = json.loads(PIN.read_text())
    with open(oldfile, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if tuple(reader.fieldnames) != weekly.FIELDS:
            raise ValueError("RETAINED_SCHEMA_CHANGED")
        old = list(reader)
    if not all(int(r["season"]) < 2026 for r in old):
        raise ValueError("OLD_ARCHIVE_OVERLAP")
    cache_bypass_transport()
    rows = weekly.acquire("stats_player", ["stats_player_week_2026.csv"])["stats_player_week_2026.csv"]
    games = weekly.acquire("schedules", ["games.csv"])["games.csv"]
    schedule = weekly.schedule_index(games, 2026)
    before, previous = weekly.normalize(rows, schedule, 2026, dt.date.fromisoformat(pin["cutoff"]))
    verify_previous(old, before, previous, pin)
    cutoff = dt.datetime.now(ZoneInfo("America/New_York")).date()
    current, c = weekly.normalize(rows, schedule, 2026, cutoff)
    if (c["latestCompleteWeek"] < previous["latestCompleteWeek"] or c["teams"] != 32
            or c["games"] < previous["games"] or c["rows"] < previous["rows"]
            or (cutoff - dt.date.fromisoformat(c["lastDate"])).days > 14):
        raise ValueError("CURRENT_COVERAGE_REGRESSION")
    if [r for r in current if int(r["week"]) <= previous["latestCompleteWeek"]] != before:
        raise ValueError("PREVIOUS_ROWS_NOT_PRESERVED")
    b = serialize(old + current)
    pathlib.Path(out).write_bytes(b)
    if weekly.reqs != 4:
        raise ValueError("REQUEST_BUDGET")
    print("NFL_REFRESH_CANDIDATE_PASS", json.dumps({
        "cutoff": cutoff.isoformat(), "combinedSha256": hashlib.sha256(b).hexdigest(),
        "combinedRawRows": len(old) + len(current), "current": c,
        "previousSnapshotExact": True, "preexistingRows": len(old) + len(before),
        "newRows": len(current) - len(before), "requests": weekly.reqs, "paidRequests": 0,
        "individualSnapsVerified": False, "promotionAllowed": False
    }))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
