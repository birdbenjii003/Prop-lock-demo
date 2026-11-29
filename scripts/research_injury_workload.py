"""Research-only comparisons; never feed these estimates into predictions."""
import json
import argparse
import csv
from pathlib import Path
from math import isfinite
import re
from collections import defaultdict, Counter
from statistics import mean, variance
from math import sqrt
from audit_injury_crosswalk import name_key
from injury_matchup_context import contexts, compare_context
from injury_workload_reliability import reliability
from probe_live_injury_crosswalk import download

def valid_id(v):
    return bool(re.fullmatch(r"[0-9]{2}-[0-9]{7}", v or ""))

def audit(injuries, rosters, games, stats, season, snaps=()):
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
    # Snap evidence must be unique for the exact player, season, week and team.
    snap_index=defaultdict(list)
    for row in snaps:
        if row.get("season")==season:
            snap_index[(row.get("team"),row.get("player_id"),row.get("week"))].append(row)
    coverage=Counter()
    for (t,p), observations in usable.items():
        for w, values in observations.items():
            records=snap_index[(t,p,w)]
            if len(records)!=1:
                coverage["snap_missing_or_duplicate"]+=1
                continue
            try:
                n=float(records[0]["offense_snaps"])
                share=float(records[0]["offense_pct"])
                if not isfinite(n) or not n.is_integer() or not 0<=n<=200 or not isfinite(share) or not 0<=share<=1 or (n==0 and share!=0) or (n>0 and share==0):
                    raise ValueError("invalid snap record")
            except (KeyError,ValueError,TypeError):
                coverage["snap_invalid"]+=1
                continue
            values.update(snaps=n,snap_share=share)
            coverage["snap_matched"]+=1
    # Use an explicitly named observed-stat denominator, not official team totals.
    totals=defaultdict(Counter)
    for (t,p), observations in usable.items():
        for w, values in observations.items():
            for metric in ("targets","carries"):
                totals[(t,w)][metric]+=values[metric]
    for (t,p), observations in usable.items():
        for w, values in observations.items():
            for metric in ("targets","carries"):
                denominator=totals[(t,w)][metric]
                if denominator>0:
                    values["observed_"+metric+"_share"]=values[metric]/denominator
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
    matchup=contexts(schedule)
    results=[]
    counts=Counter()
    for (t,a),weeks in sorted(absences.items()):
        # Positive recorded opportunities corroborate participation, not health.
        present={w for w,v in usable.get((t,a),{}).items() if v["targets"]+v["carries"]>0}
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
            for metric in ("targets","carries","snaps","snap_share","observed_targets_share","observed_carries_share"):
                x=[observations[w][metric] for w in pw if metric in observations[w]]
                y=[observations[w][metric] for w in aw if metric in observations[w]]
                if min(len(x),len(y))<5:
                    counts["metric_insufficient_sample"]+=1
                    continue
                if not any(x+y):
                    counts["all_zero_metrics"]+=1
                    continue
                counts["informative_metrics"]+=1
                context=compare_context(observations,pw,aw,metric,t,matchup)
                results.append(dict(team=t,player_id=p,teammate_id=a,metric=metric,position=role,
                    present_n=len(x),absence_candidate_n=len(y),present_mean=mean(x),
                    absence_candidate_mean=mean(y),difference=mean(y)-mean(x),
                    descriptive_standard_error=sqrt(variance(x)/len(x)+variance(y)/len(y)),
                    matchup_context=context,reliability=reliability(x,y,context)))
    return dict(season=season,counts=dict(counts),comparisons=results,snap_coverage=dict(coverage),
                share_denominator="observed_valid_player_rows_not_verified_team_totals",
                retrospective_only=True,final_inactive_verified=False,
                pregame_timestamp_verified=False,causal_claim=False,projection_enabled=False)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--season', type=int, choices=(2023,2024,2025), default=2025)
    parser.add_argument('--export', type=Path, help='Write research-only JSON to a new local file')
    args=parser.parse_args()
    season=args.season
    i=download(f"injuries/injuries_{season}.csv",{"gsis_id","season","week","team","full_name","report_status"})
    r=download(f"weekly_rosters/roster_weekly_{season}.csv",{"gsis_id","season","week","team","full_name","game_type","status"})
    g=download("schedules/games.csv",{"season","week","game_type","game_id","home_team","away_team","home_score","away_score"})
    s=download(f"stats_player/stats_player_week_{season}.csv",{"season","week","season_type","player_id","opponent_team","targets","carries","position"})
    snap_path=Path(__file__).resolve().parent.parent/"data/nfl_verified_snaps_2023_2025.csv"
    if snap_path.stat().st_size>32_000_000:
        raise ValueError("Snap file exceeds bound")
    with snap_path.open(encoding="utf-8-sig",newline="") as file:
        reader=csv.DictReader(file)
        if not {"player_id","season","week","team","offense_snaps","offense_pct"} <= set(reader.fieldnames or []):
            raise ValueError("Missing snap schema")
        result=audit(i,r,g,s,season,list(reader))
    if args.export:
        from injury_research_export import build_export
        payload=build_export(result)
        with args.export.open("x",encoding="utf-8") as output:
            json.dump(payload,output,indent=2,allow_nan=False)
            output.write("\n")
    comparisons=result.pop("comparisons")
    result["comparison_count"]=len(comparisons)
    result["reliability_status"]=dict(Counter(x["reliability"]["status"] for x in comparisons))
    result["matchup_context_status"]=dict(Counter(x["matchup_context"]["status"] for x in comparisons))
    result["comparisons_by_metric"]=dict(Counter(x["metric"] for x in comparisons))
    result["sample_comparisons"]=comparisons[:6]
    print(json.dumps(result,indent=2,allow_nan=False))
    # Zero adequate samples is a valid coverage finding, not readiness.
    return 0 if result["counts"].get("pairs_with_absence_observation",0)>0 else 1

if __name__=="__main__":
    raise SystemExit(main())
