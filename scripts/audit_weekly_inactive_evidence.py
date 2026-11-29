"""Research-only historical absence corroboration; no causal or projection claims."""
import json
import re
from collections import Counter, defaultdict
from probe_live_injury_crosswalk import download
from audit_injury_crosswalk import name_key

def audit(injuries, weekly, season):
    index = defaultdict(list)
    reports = defaultdict(list)
    for row in weekly:
        if row.get("season")==str(season) and row.get("game_type")=="REG":
            index[(row.get("gsis_id"),row.get("week"))].append(row)
    for row in injuries:
        types=[row[k] for k in ("game_type","season_type") if k in row]
        if row.get("season")==str(season) and types and all(t=="REG" for t in types):
            reports[(row.get("gsis_id"),row.get("week"))].append(row)
    counts=Counter()
    for (gsis,week), entries in reports.items():
        if not any((r.get("report_status") or "").strip().casefold()=="out" for r in entries):
            continue
        if not re.fullmatch(r"[0-9]{2}-[0-9]{7}",gsis or "") or not re.fullmatch(r"(?:[1-9]|1[0-8])",week or ""):
            counts["invalid_identity_or_week"]+=1
            continue
        rows=index[(gsis,week)]
        if len(entries)!=1 or len(rows)!=1:
            counts["missing_or_ambiguous_evidence"]+=1
            continue
        i,r=entries[0],rows[0]
        if not i.get("team") or i["team"]!=r.get("team") or not name_key(i.get("full_name")) or name_key(i.get("full_name"))!=name_key(r.get("full_name")):
            counts["identity_conflict"]+=1
            continue
        status=(r.get("status") or "").strip().upper()
        if status=="INA":
            counts["out_and_weekly_inactive_candidate"]+=1
        elif status=="ACT":
            counts["out_and_active_conflict"]+=1
        else:
            counts["other_or_unknown_roster_status"]+=1
    return {"season":season,"counts":dict(counts),"rows":sum(counts.values()),
            "game_completion_verified":False,"pregame_timestamp_verified":False,
            "projection_enabled":False,"confirmed_inactive":0}

def main():
    season=2025
    injuries=download(f"injuries/injuries_{season}.csv",{"gsis_id","season","week","team","full_name","report_status"})
    weekly=download(f"weekly_rosters/roster_weekly_{season}.csv",{"gsis_id","season","week","team","full_name","game_type","status"})
    result=audit(injuries,weekly,season)
    print(json.dumps(result,indent=2))
    return 0 if result["counts"].get("out_and_weekly_inactive_candidate",0)>0 else 1

if __name__=="__main__":
    raise SystemExit(main())
