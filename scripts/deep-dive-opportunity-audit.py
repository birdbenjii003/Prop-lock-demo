"""Research-only opportunity benchmark; no live predictions."""
import importlib.util
from pathlib import Path
import math,json,statistics as st
from collections import defaultdict
spec=importlib.util.spec_from_file_location("cal",Path(__file__).with_name("deep-dive-calibration.py"))
cal=importlib.util.module_from_spec(spec)
spec.loader.exec_module(cal)
FIELDS={"rushing_yards":"carries","receiving_yards":"targets","passing_yards":"attempts","receptions":"targets"}
MODELS=("baseline","opportunity","blend")
def number(row,key):
    try:v=float(row.get(key) or "nan")
    except (ValueError,TypeError):return None
    return v if math.isfinite(v) else None
def opportunity(prior):
    # Keep explicit zeros; never turn missing volume into zero.
    tail=prior[-10:]
    if len(tail)<5 or any(v is None or v<0 or v>100 for _,v in tail):return None
    total=sum(v for _,v in tail)
    if total<=0:return None
    return st.mean(v for _,v in tail[-5:])*sum(y for y,_ in tail)/total
def collect(rows):
    histories=defaultdict(list)
    seen=set()
    for r in rows:
        if r.get("season_type")!="REG":continue
        pid=r["player_id"];year,week=int(r["season"]),int(r["week"])
        key=pid,year,week
        if key in seen:raise ValueError("Duplicate player-week")
        seen.add(key)
        for stat,field in FIELDS.items():
            y=number(r,stat)
            if y is None or not (-100 if stat.endswith("_yards") else 0)<=y<=5000:continue
            v=number(r,field)
            if v is not None and (v<0 or v>100 or not v.is_integer() or (v==0 and y!=0) or (stat=="receptions" and y>v)):v=None
            histories[pid,stat].append((year,week,y,v))
    groups={s:{y:[] for y in (2024,2025,2026)} for s in FIELDS}
    coverage={s:{y:0 for y in (2024,2025,2026)} for s in FIELDS}
    for (pid,stat),games in histories.items():
        games.sort(key=lambda g:g[:2])
        for i,(year,week,actual,_) in enumerate(games):
            if year not in groups[stat] or i<5:continue
            prior=games[:i]
            minimum=cal.ACTIVITY[stat][1]
            if sum(v is not None and v>=minimum for _,_,_,v in prior[-5:])<2:continue
            coverage[stat][year]+=1
            baseline=cal.predict([g[2] for g in prior])
            opp=opportunity([(g[2],g[3]) for g in prior])
            if opp is None:continue
            groups[stat][year].append(dict(player=pid,week=week,actual=actual,baseline=baseline,opportunity=opp,blend=(baseline+opp)/2))
    return groups,coverage
def mae(rows,m):return st.mean(abs(r["actual"]-r[m]) for r in rows)
def audit(rows):
    groups,coverage=collect(rows)
    out={}
    for stat,parts in groups.items():
        dev,calibration,test=(parts[y] for y in (2024,2025,2026))
        counts={str(y):{"eligible":coverage[stat][y],"paired":len(parts[y])} for y in parts}
        ready=len(dev)>=80 and len(calibration)>=80 and len(test)>=50 and all(len({r["player"] for r in p})>=15 for p in (dev,calibration,test))
        report=dict(counts=counts,status="descriptive_only" if ready else "insufficient_evidence")
        if ready:
            selected=min(MODELS,key=lambda m:(mae(dev,m),MODELS.index(m)))
            report["selected"]=selected
            report["development_mae"]={m:mae(dev,m) for m in MODELS}
            report["evaluation"]={}
            for m in MODELS:
                radius=cal.quantile_higher([abs(r["actual"]-r[m]) for r in calibration],.8)
                report["evaluation"][m]=dict(mae=mae(test,m),radius=radius,coverage=sum(abs(r["actual"]-r[m])<=radius for r in test)/len(test))
        out[stat]=report
    return dict(research_only=True,production_changes=False,development_year=2024,calibration_year=2025,evaluation_year=2026,groups=out,caveats=["2026 is previously examined; evaluation of unselected alternatives is exploratory.","Observed player-week records do not establish complete participation or game-day status.","No snap or high-value opportunity inputs yet; no future coverage guarantee."])
if __name__=="__main__":
    rows=cal.load(cal.ARCHIVE)+cal.load(cal.CURRENT)
    if not {2023,2024,2025,2026}.issubset({int(r["season"]) for r in rows}):raise SystemExit("Required seasons unavailable")
    print(json.dumps(audit(rows),indent=2,allow_nan=False))
