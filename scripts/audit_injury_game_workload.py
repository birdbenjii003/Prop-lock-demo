"""Retrospective coverage audit, not confirmed pregame absence or causal effect."""
import json
import re
from collections import Counter, defaultdict
from probe_live_injury_crosswalk import download
from audit_injury_crosswalk import name_key

def audit(injuries, rosters, games, stats, season):
    period = str(season)
    reports, weekly, schedule, workload = (defaultdict(list) for _ in range(4))
    for r in injuries:
        types = [r[k] for k in ("game_type", "season_type") if k in r]
        if r.get("season") == period and types and all(t == "REG" for t in types):
            reports[(r.get("gsis_id"), r.get("week"))].append(r)
    for r in rosters:
        if r.get("season") == period and r.get("game_type") == "REG":
            weekly[(r.get("gsis_id"), r.get("week"))].append(r)
    for g in games:
        if g.get("season") == period and g.get("game_type") == "REG":
            for team, opp in ((g.get("home_team"),g.get("away_team")),(g.get("away_team"),g.get("home_team"))):
                schedule[(g.get("week"),team)].append((g,opp))
    for r in stats:
        if r.get("season") == period and r.get("season_type") == "REG":
            workload[(r.get("week"),r.get("team") or r.get("recent_team"))].append(r)
    counts = Counter()
    pairs = set()
    for (gsis, week), entries in reports.items():
        if len(entries) != 1 or (entries[0].get("report_status") or "").strip().casefold() != "out":
            continue
        i = entries[0]
        rs = weekly[(gsis,week)]
        team = i.get("team")
        if not re.fullmatch(r"[0-9]{2}-[0-9]{7}",gsis or "") or not team or len(rs)!=1:
            continue
        r = rs[0]
        if r.get("team")!=team or not name_key(i.get("full_name")) or name_key(i.get("full_name"))!=name_key(r.get("full_name")) or (r.get("status") or "").strip().upper()!="INA":
            continue
        counts["absence_candidates"] += 1
        gs = schedule[(week,team)]
        if len(gs)!=1:
            counts["missing_or_ambiguous_game"]+=1
            continue
        game,opp=gs[0]
        if not game.get("game_id") or not opp or not all(re.fullmatch(r"[0-9]{1,3}",str(game.get(k) or "")) for k in ("home_score","away_score")):
            counts["missing_final_score_evidence"]+=1
            continue
        rows=workload[(week,team)]
        if any(s.get("player_id")==gsis for s in rows):
            counts["absent_player_stat_row_conflict"]+=1
            continue
        seen=Counter(s.get("player_id") for s in rows)
        matched=0
        for s in rows:
            player=s.get("player_id")
            if not re.fullmatch(r"[0-9]{2}-[0-9]{7}",player or "") or seen[player]!=1 or s.get("opponent_team")!=opp:
                continue
            if not all(re.fullmatch(r"[0-9]{1,3}",str(s.get(k) or "")) and int(s[k])<=100 for k in ("targets","carries")):
                continue
            if int(s["targets"])+int(s["carries"])==0:
                continue
            pairs.add((game["game_id"],gsis,player))
            matched+=1
        counts["scored_game_with_workload" if matched else "no_eligible_workload"]+=1
    return {"season":season,"counts":dict(counts),"candidate_player_game_pairs":len(pairs),
            "final_inactive_verified":False,"pregame_timestamp_verified":False,
            "causal_claim":False,"projection_enabled":False}

def main():
    season=2025
    injuries=download(f"injuries/injuries_{season}.csv",{"gsis_id","season","week","team","full_name","report_status"})
    rosters=download(f"weekly_rosters/roster_weekly_{season}.csv",{"gsis_id","season","week","team","full_name","game_type","status"})
    games=download("schedules/games.csv",{"season","week","game_type","game_id","home_team","away_team","home_score","away_score"})
    stats=download(f"stats_player/stats_player_week_{season}.csv",{"season","week","season_type","player_id","opponent_team","targets","carries"})
    if stats and not ("team" in stats[0] or "recent_team" in stats[0]):
        raise ValueError("Missing player statistics team column")
    result=audit(injuries,rosters,games,stats,season)
    print(json.dumps(result,indent=2))
    return 0 if result["candidate_player_game_pairs"] else 1

if __name__=="__main__":
    raise SystemExit(main())
