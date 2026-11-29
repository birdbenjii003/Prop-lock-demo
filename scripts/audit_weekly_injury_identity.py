"""Read-only weekly identity evidence; not individual injury freshness."""
import sys
import json
from collections import Counter, defaultdict
from probe_live_injury_crosswalk import download
from audit_injury_crosswalk import name_key
import re

def classify_espn(raw, expected):
    value = str(raw or "").strip()
    if value.casefold() in ("", "na", "nan", "null", "none"):
        return "weekly_id_missing"
    if re.fullmatch(r"[1-9][0-9]*", value):
        return "exact" if value == expected else "weekly_id_conflict"
    if re.fullmatch(r"[1-9][0-9]*[.]0+", value):
        return "format_only" if value.split(".")[0] == expected else "weekly_id_conflict"
    return "weekly_id_invalid"

def audit(injuries, players, weekly, season, week):
    forward, reverse, by_id = defaultdict(set), defaultdict(set), defaultdict(list)
    for p in players:
        g,e = p.get("gsis_id",""),p.get("espn_id","")
        if re.fullmatch(r"\d{2}-\d{7}",g or "") and re.fullmatch(r"[1-9]\d*",e or ""):
            forward[g].add(e)
            reverse[e].add(g)
    for r in weekly:
        if r.get("season")==str(season) and r.get("week")==str(week) and r.get("game_type")=="REG":
            by_id[r.get("gsis_id")].append(r)
    weekly_reverse = defaultdict(set)
    for g, records in by_id.items():
        for record in records:
            raw = str(record.get("espn_id") or "").strip()
            if re.fullmatch(r"[1-9][0-9]*(?:[.]0+)?", raw):
                weekly_reverse[raw.split(".")[0]].add(g)
    counts = Counter()
    diagnostics = Counter()
    for i in injuries:
        if i.get("season")!=str(season) or i.get("week")!=str(week):
            continue
        types=[i[k] for k in ("season_type","game_type") if k in i]
        if not types or any(t!="REG" for t in types):
            continue
        g=i.get("gsis_id","")
        ids=forward[g]
        rows=by_id[g]
        if not ids:
            status="missing_crosswalk"
        elif len(ids)!=1 or len(reverse[next(iter(ids))])!=1:
            status="conflicting_crosswalk"
        elif len(rows)!=1:
            status="missing_or_ambiguous_weekly_roster"
        elif classify_espn(rows[0].get("espn_id"), next(iter(ids))) not in ("exact", "format_only", "weekly_id_missing"):
            status=classify_espn(rows[0].get("espn_id"), next(iter(ids)))
        elif not i.get("team") or i["team"]!=rows[0].get("team"):
            status="weekly_team_mismatch"
        elif not name_key(i.get("full_name")) or name_key(i.get("full_name"))!=name_key(rows[0].get("full_name")):
            status="weekly_name_mismatch"
        elif weekly_reverse[next(iter(ids))] - {g}:
            status="weekly_reverse_conflict"
        else:
            kind = classify_espn(rows[0].get("espn_id"), next(iter(ids)))
            status = "crosswalk_recovered_candidate" if kind == "weekly_id_missing" else "weekly_identity_candidate"
            diagnostics[kind] += 1
        counts[status]+=1
    return {"season":season,"week":week,"rows":sum(counts.values()),"counts":dict(counts),"matched_id_formats":dict(diagnostics),
            "individual_freshness_verified":False,"projection_enabled":False}

def main():
    season,week=map(int,sys.argv[1:])
    if not 2009<=season<=2100 or not 1<=week<=18:
        raise ValueError("Invalid period")
    injuries=download(f"injuries/injuries_{season}.csv",{"gsis_id","full_name","team","season","week"})
    players=download("players/players.csv",{"gsis_id","espn_id"})
    weekly=download(f"weekly_rosters/roster_weekly_{season}.csv",{"gsis_id","espn_id","full_name","team","season","week","game_type"})
    result=audit(injuries,players,weekly,season,week)
    print(json.dumps(result,indent=2))
    return 0 if sum(result["counts"].get(k,0) for k in ("weekly_identity_candidate","crosswalk_recovered_candidate"))>0 else 1

if __name__=="__main__":
    sys.exit(main())
