"""Retrospective context sensitivity, not a causal adjustment or prediction."""
from collections import defaultdict
from statistics import mean
import math
import re

def contexts(schedule):
    # schedule maps (team, week) to [(game, opponent)].
    history=defaultdict(list)
    result={}
    for w in range(1,19):
        pending=[]
        for (team,week), entries in schedule.items():
            if str(w)!=week or len(entries)!=1:
                continue
            g,opp=entries[0]
            if not team or not opp or team==opp or not g.get("game_id"):
                continue
            other=schedule.get((opp,week),[])
            if len(other)!=1 or other[0][0]!=g or other[0][1]!=team:
                continue
            if not all(re.fullmatch(r"[0-9]{1,3}",str(g.get(k,""))) for k in ("home_score","away_score")):
                continue
            home=team==g.get("home_team")
            allowed=int(g["away_score"] if home else g["home_score"])
            neutral=str(g.get("location","")).casefold()=="neutral"
            if len(history[opp])>=3:
                result[(team,week)]=(mean(history[opp]),"neutral" if neutral else "home" if home else "away")
            pending.append((team,allowed))
        for team,allowed in pending:
            history[team].append(allowed)
    return result

def compare_context(observations, present, absent, metric, team, context, tolerance=5):
    """Greedy nearest matching without replacement; same venue and prior opponent points allowed.
    This is a sensitivity check, not a full adjustment for defensive tendencies.
    """
    if not math.isfinite(tolerance) or tolerance<0:
        raise ValueError("Invalid context tolerance")
    p={w for w in present if metric in observations[w] and (team,w) in context}
    a={w for w in absent if metric in observations[w] and (team,w) in context}
    candidates=[]
    for x in p:
        for y in a:
            cx,cy=context[(team,x)],context[(team,y)]
            distance=abs(cx[0]-cy[0])
            if x!=y and cx[1]==cy[1] and distance<=tolerance:
                candidates.append((distance,x,y))
    matched=[]
    for distance,x,y in sorted(candidates):
        if x in p and y in a:
            p.remove(x)
            a.remove(y)
            matched.append((x,y))
    n=len(matched)
    return {"matched_n":n,"difference":mean(observations[y][metric]-observations[x][metric] for x,y in matched) if n>=5 else None,
            "status":"descriptive_context_matched" if n>=5 else "insufficient_context_matches",
            "causal_claim":False,"projection_enabled":False}
