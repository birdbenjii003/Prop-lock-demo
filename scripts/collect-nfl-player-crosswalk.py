#!/usr/bin/env python3
"""Retain a bounded, exact-ID nflverse player crosswalk; never infer by name."""
import argparse
import csv
import datetime as dt
import importlib.util
import io
import json
from pathlib import Path
import re
import urllib.request

URL = "https://github.com/nflverse/nflverse-data/releases/download/players/players.csv"
MAX_BYTES = 20_000_000
UTC = dt.timezone.utc
spec = importlib.util.spec_from_file_location("schedule", Path(__file__).with_name("collect-nfl-schedule.py"))
schedule = importlib.util.module_from_spec(spec)
spec.loader.exec_module(schedule)

def convert(text, now):
    reader = csv.DictReader(io.StringIO(text))
    required = {"gsis_id", "espn_id", "display_name"}
    if not required <= set(reader.fieldnames or []):
        raise ValueError("Missing crosswalk columns")
    entries = set()
    for row in reader:
        gsis, espn, name, pos = ((row.get(key) or "").strip() for key in ("gsis_id", "espn_id", "display_name", "position"))
        if not re.fullmatch(r"00-\d{7}", gsis) or not re.fullmatch(r"[0-9]{1,12}", espn) or not 2 <= len(name) <= 100 or len(pos) > 20:
            continue
        entries.add((gsis, espn, name, pos))
    if not 1 <= len(entries) <= 100_000:
        raise ValueError("Invalid crosswalk bounds")
    return {"schemaVersion": 1, "source": "nflverse/players", "verification": "unverified", "fetchedAt": now.isoformat().replace("+00:00", "Z"), "count": len(entries), "entries": [{"gsisId": g, "espnId": e, "name": n, "position": p} for g,e,n,p in sorted(entries)]}

def reusable(path, now):
    try:
        if path.stat().st_size > 10_000_000:
            return False
        value = json.loads(path.read_text())
        age = now-dt.datetime.fromisoformat(value["fetchedAt"].replace("Z","+00:00"))
        return value.get("schemaVersion")==1 and value.get("source")=="nflverse/players" and value.get("verification")=="unverified" and 1000 <= value.get("count",0)==len(value["entries"]) <= 100_000 and dt.timedelta(0)<=age<dt.timedelta(days=6)
    except (OSError,ValueError,TypeError,KeyError):
        return False

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",default="data/live/nfl_player_crosswalk.json")
    args=parser.parse_args()
    out=Path(args.out)
    now=dt.datetime.now(UTC).replace(microsecond=0)
    if reusable(out,now):
        print("NFL_CROSSWALK_REUSED")
        return
    req=urllib.request.Request(URL,headers={"User-Agent":"PropLockResearchSnapshot/1.0","Accept":"text/csv"})
    with urllib.request.urlopen(req,timeout=25) as response:
        if response.status!=200:
            raise ValueError("Crosswalk HTTP failure")
        blob=response.read(MAX_BYTES+1)
    if len(blob)>MAX_BYTES:
        raise ValueError("Crosswalk response exceeds bound")
    result=convert(blob.decode("utf-8-sig"),dt.datetime.now(UTC).replace(microsecond=0))
    if result["count"]<1000:
        raise ValueError("Crosswalk source unexpectedly small")
    schedule.save_atomic(out,result)
    print(f"NFL_CROSSWALK_PASS entries={result['count']}")

if __name__=="__main__":
    main()
