"""Research-only audit of injury report Out designations and positive snaps.
An Out report is not a verified final inactive list. Never infer absence from missing snaps.
"""
import csv
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from probe_live_injury_crosswalk import download

ROOT = Path(__file__).resolve().parent.parent

def audit(injuries, snaps, season):
    index = defaultdict(list)
    for s in snaps:
        if s.get("season") == str(season):
            index[(s.get("player_id"), s.get("week"), s.get("team"))].append(s)
    counts = Counter()
    seen = Counter((r.get("gsis_id"),r.get("week"),r.get("team")) for r in injuries
                   if r.get("season")==str(season) and (r.get("report_status") or "").strip().casefold()=="out")
    for (player, week, team), n in seen.items():
        if n != 1:
            counts["duplicate_out_designation_keys"] += 1
            continue
        if not re.fullmatch(r"[0-9]{2}-[0-9]{7}",player or "") or not re.fullmatch(r"(?:[1-9]|1[0-9]|2[0-2])",week or "") or not team:
            counts["invalid_identity_or_period"] += 1
            continue
        rows = index[(player,week,team)]
        if not rows:
            counts["out_report_no_snap_record_unconfirmed"] += 1
        elif len(rows)!=1:
            counts["ambiguous_snap_record"] += 1
        else:
            try:
                value = int(rows[0]["offense_snaps"])
                if not 0 <= value <= 200:
                    raise ValueError("Invalid snaps")
            except (ValueError,TypeError,KeyError):
                counts["invalid_snap_record"] += 1
                continue
            counts["out_report_positive_offensive_snaps_conflict" if value else "out_report_zero_offensive_snaps_unconfirmed"] += 1
    return {"season":season,"unique_out_designation_keys":len(seen),"counts":dict(counts),
            "confirmed_inactive":0,"projection_enabled":False}

def main():
    path=ROOT/"data/nfl_verified_snaps_2023_2025.csv"
    if path.stat().st_size>32_000_000:
        raise ValueError("Snap file exceeds bound")
    with path.open(encoding="utf-8-sig",newline="") as file:
        reader=csv.DictReader(file)
        if not {"player_id","season","week","team","offense_snaps"} <= set(reader.fieldnames or []):
            raise ValueError("Missing verified snap columns")
        snaps=list(reader)
    season=2025
    injuries=download(f"injuries/injuries_{season}.csv",{"gsis_id","season","week","team","report_status"})
    result=audit(injuries,snaps,season)
    print(json.dumps(result,indent=2))
    if not result["unique_out_designation_keys"]:
        raise SystemExit(1)

if __name__=="__main__":
    main()
