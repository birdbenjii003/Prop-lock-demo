"""Research-only estimator benchmark; no production estimator changes."""
import importlib.util
import json
import math
import statistics as st
from collections import defaultdict
from pathlib import Path
spec=importlib.util.spec_from_file_location("calibration",Path(__file__).with_name("deep-dive-calibration.py"))
cal=importlib.util.module_from_spec(spec)
spec.loader.exec_module(cal)
MODELS=("baseline","last5","last10","median10","recent_weighted")
def estimates(prior):
    if len(prior)<5:return {}
    tail=prior[-10:]
    return dict(baseline=cal.predict(prior),last5=st.mean(prior[-5:]),last10=st.mean(tail),median10=st.median(tail),recent_weighted=sum((i+1)*v for i,v in enumerate(tail))/sum(range(1,len(tail)+1)))
def collect(rows):
    history=defaultdict(list)
    seen=set()
    for r in rows:
        pid=r["player_id"]
        year,week=int(r["season"]),int(r["week"])
        key=(pid,year,week)
        if key in seen:raise ValueError("Duplicate player-week")
        seen.add(key)
        for stat in cal.FIELDS:
            try:v=float(r.get(stat) or "nan")
            except ValueError:continue
            if not math.isfinite(v) or not (-100 if stat.endswith("_yards") else 0)<=v<=5000:continue
            history[pid,stat].append((year,week,v,r))
    result={s:{y:[] for y in (2024,2025,2026)} for s in cal.FIELDS}
    for (pid,stat),games in history.items():
        games.sort(key=lambda g:g[:2])
        field,minimum=cal.ACTIVITY[stat]
        for i,(year,week,actual,r) in enumerate(games):
            if year not in result[stat] or i<5:continue
            activity=[]
            for _,_,_,old in games[i-5:i]:
                try:vol=float(old.get(field) or "nan")
                except ValueError:continue
                activity.append(math.isfinite(vol) and vol>=minimum)
            if sum(activity)<2:continue
            predictions=estimates([g[2] for g in games[:i]])
            result[stat][year].append(dict(player=pid,actual=actual,predictions=predictions))
    return result
def mae(rows,model):
    return st.mean(abs(r["actual"]-r["predictions"][model]) for r in rows)
def choose(dev):
    if len(dev)<80 or len({r["player"] for r in dev})<15:return None
    return min(MODELS,key=lambda m:(mae(dev,m),MODELS.index(m)))
def audit(rows):
    groups={}
    for stat,parts in collect(rows).items():
        dev,calibration,test=(parts[y] for y in (2024,2025,2026))
        selected=choose(dev)
        ready=selected is not None and len(calibration)>=80 and len(test)>=50 and len({r["player"] for r in test})>=15
        group=dict(development_count=len(dev),calibration_count=len(calibration),evaluation_count=len(test),evaluation_players=len({r["player"] for r in test}),selected=selected,status="descriptive_only" if ready else "insufficient_evidence")
        if ready:
            metrics={}
            for model in dict.fromkeys(("baseline",selected)):
                radius=cal.quantile_higher([abs(r["actual"]-r["predictions"][model]) for r in calibration],.8)
                metrics[model]=dict(mae=mae(test,model),radius=radius,coverage=sum(abs(r["actual"]-r["predictions"][model])<=radius for r in test)/len(test))
            group["development_mae"]={m:mae(dev,m) for m in MODELS}
            group["evaluation"]=metrics
        groups[stat]=group
    return dict(research_only=True,production_changes=False,development_year=2024,calibration_year=2025,evaluation_year=2026,groups=groups,caveats=["2026 was previously examined; this is not a pristine independent holdout.","Repeated player and game observations are dependent.","No prop probability or future coverage guarantee."])
if __name__=="__main__":
    rows=cal.load(cal.ARCHIVE)+cal.load(cal.CURRENT)
    if not {2023,2024,2025,2026}.issubset({int(r["season"]) for r in rows}):raise SystemExit("Required seasons unavailable")
    print(json.dumps(audit(rows),indent=2,allow_nan=False))
