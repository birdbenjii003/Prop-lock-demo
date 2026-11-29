"""Research-only comparisons; never feed these estimates into predictions."""
import json
import argparse
import re
from collections import defaultdict, Counter
from statistics import mean, variance
from math import sqrt
from audit_injury_crosswalk import name_key
from probe_live_injury_crosswalk import download

def valid_id(v):
    return bool(re.fullmatch(r"[0-9]{2}-[0-9]{7}", v or ""))

def audit(injuries, rosters, games, stats, season):
    season = str(season)
    roster, reports, schedule, player_rows = (defaultdict(list) for _ in range(4))
    for r in rosters:
        if r.get("season")==season and r.get("game_type")=="REG":
            roster[(r.get("gsis_id"),r.get("week"))].append(r)
    for r in injuries:
        types=[r[k] for k in ("game_type","season_type") if k in r]
        if r.get("season")==season and types and all(t=="REG" for t in types):
            reports[(r.get("gsis_id"),r.get("week"))].append(r)
    for g in games:
        if g.get("season")==season and g.get("game_type")=="REG":
            for t,o in ((g.get("home_team"),g.get("away_team")),(g.get("away_team"),g.get("home_team"))):
                schedule[(t,g.get("week"))].append((g,o))
    for s in stats:
        if s.get("season")==season and s.get("season_type")=="REG":
            player_rows[(s.get("player_id"),s.get("week"))].append(s)
    usable=defaultdict(dict)
    roles=defaultdict(set)
    for (p,w),rows in player_rows.items():
        if not valid_id(p) or len(rows)!=1:
            continue
        s=rows[0]
        t=s.get("team") or s.get("recent_team")
        gs=schedule[(t,w)]
        if not t or len(gs)!=1:
            continue
        g,o=gs[0]
        if not g.get("game_id") or not o or s.get("opponent_team")!=o or not all(re.fullmatch(r"[0-9]{1,3}",str(g.get(k,""))) for k in ("home_score","away_score")):
            continue
        if not all(re.fullmatch(r"[0-9]{1,3}",str(s.get(k,""))) and int(s[k])<=100 for k in ("targets","carries")):
            continue
        usable[(t,p)][w]={k:int(s[k]) for k in ("targets","carries")}
        roles[(t,p)].add((s.get("position") or "").strip().upper())
    absences=defaultdict(set)
    for (p,w),rs in reports.items():
        rr=roster[(p,w)]
        if not valid_id(p) or len(rs)!=1 or len(rr)!=1:
            continue
        i,r=rs[0],rr[0]
        t=i.get("team")
        if not t or t!=r.get("team") or not name_key(i.get("full_name")) or name_key(i.get("full_name"))!=name_key(r.get("full_name")):
            continue
        if (i.get("report_status") or "").strip().casefold()=="out" and (r.get("status") or "").strip().upper()=="INA" and not player_rows[(p,w)]:
            absences[(t,p)].add(w)
    results=[]
    counts=Counter()
    for (t,a),weeks in sorted(absences.items()):
        # Positive recorded opportunities corroborate participation, not health.
        present={w for w,v in usable.get((t,a),{}).items() if sum(v.values())>0}
        for (team,p),observations in usable.items():
            if team!=t or p==a:
                continue
            # Retain recorded zeros in both cohorts; never fabricate missing rows.
            aw=sorted(weeks & observations.keys())
            pw=sorted(present & observations.keys())
            if not aw:
                continue
            counts["pairs_with_absence_observation"]+=1
            if min(len(aw),len(pw))<5:
                counts["insufficient_sample"]+=1
                continue
            counts["adequate_sample"]+=1
            role_set=roles[(team,p)]
            role=next(iter(role_set)) if len(role_set)==1 else ""
            if role not in ("QB","RB","FB","WR","TE"):
                counts["non_skill_or_unknown_role_pairs"]+=1
                continue
            counts["role_eligible_pairs"]+=1
            for metric in ("targets","carries"):
                x=[observations[w][metric] for w in pw]
                y=[observations[w][metric] for w in aw]
                if not any(x+y):
                    counts["all_zero_metrics"]+=1
                    continue
                counts["informative_metrics"]+=1
                results.append(dict(team=t,player_id=p,teammate_id=a,metric=metric,position=role,
                    present_n=len(x),absence_candidate_n=len(y),present_mean=mean(x),
                    absence_candidate_mean=mean(y),difference=mean(y)-mean(x),
                    descriptive_standard_error=sqrt(variance(x)/len(x)+variance(y)/len(y))))
    return dict(season=season,counts=dict(counts),comparisons=results,
                retrospective_only=True,final_inactive_verified=False,
                pregame_timestamp_verified=False,causal_claim=False,projection_enabled=False)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--season', type=int, choices=(2023,2024,2025), default=2025)
    season=parser.parse_args().season
    i=download(f"injuries/injuries_{season}.csv",{"gsis_id","season","week","team","full_name","report_status"})
    r=download(f"weekly_rosters/roster_weekly_{season}.csv",{"gsis_id","season","week","team","full_name","game_type","status"})
    g=download("schedules/games.csv",{"season","week","game_type","game_id","home_team","away_team","home_score","away_score"})
    s=download(f"stats_player/stats_player_week_{season}.csv",{"season","week","season_type","player_id","opponent_team","targets","carries","position"})
    result=audit(i,r,g,s,season)
    comparisons=result.pop("comparisons")
    result["comparison_count"]=len(comparisons)
    result["sample_comparisons"]=comparisons[:6]
    print(json.dumps(result,indent=2,allow_nan=False))
    # Zero adequate samples is a valid coverage finding, not readiness.
    return 0 if result["counts"].get("pairs_with_absence_observation",0)>0 else 1

if __name__=="__main__":
    raise SystemExit(main())
