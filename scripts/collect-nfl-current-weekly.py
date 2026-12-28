#!/usr/bin/env python3
"""Bounded private NFL weekly source validation. No paid APIs or publication."""
import csv,datetime as dt,hashlib,io,json,os,pathlib,re,sys,urllib.request
from collections import Counter,defaultdict
from zoneinfo import ZoneInfo
REPO="nflverse/nflverse-data"
STATS=("attempts","passing_yards","rushing_yards","receiving_yards","receptions","targets","passing_tds","rushing_tds","receiving_tds","passing_interceptions","carries")
FIELDS=("player_display_name","player_id","recent_team","opponent_team","season","week","season_type",*STATS)
reqs=0
def get(url,limit,metadata=False):
    global reqs
    reqs+=1
    if reqs>5:raise ValueError("NFL_REQUEST_BUDGET_EXCEEDED")
    q=urllib.request.Request(url,headers={"User-Agent":"Prop Lock private research/1.0","Accept":"*/*"})
    if metadata and os.environ.get("GITHUB_TOKEN"):q.add_unredirected_header("Authorization","Bearer "+os.environ["GITHUB_TOKEN"])
    with urllib.request.urlopen(q,timeout=60) as r:b=r.read(limit+1)
    if len(b)>limit:raise ValueError("RESPONSE_LIMIT")
    return b
def acquire(tag,names):
    meta=json.loads(get(f"https://api.github.com/repos/{REPO}/releases/tags/{tag}",4_000_000,True))
    if meta["tag_name"]!=tag:raise ValueError("RELEASE_TAG_MISMATCH")
    result={}
    for name in names:
        matches=[a for a in meta["assets"] if a["name"]==name]
        if len(matches)!=1:raise ValueError("ASSET_NOT_UNIQUE:"+name)
        a=matches[0];url=f"https://github.com/{REPO}/releases/download/{tag}/{name}"
        if a["browser_download_url"]!=url or not re.fullmatch(r"sha256:[0-9a-f]{64}",a.get("digest") or "") or not 0<a["size"]<35_000_000:raise ValueError("ASSET_METADATA_INVALID:"+name)
        b=get(url,a["size"]);sha=hashlib.sha256(b).hexdigest()
        if len(b)!=a["size"] or a["digest"]!="sha256:"+sha:raise ValueError("ASSET_DIGEST_CONFLICT:"+name)
        rd=csv.DictReader(io.StringIO(b.decode("utf-8-sig")));columns=rd.fieldnames
        if not columns or len(columns)!=len(set(columns)):raise ValueError("CSV_SCHEMA_CONFLICT")
        rows=list(rd)
        if any(None in r for r in rows):raise ValueError("CSV_ROW_WIDTH_CONFLICT")
        result[name]=rows
        print("NFL_CURRENT_ASSET",json.dumps({"name":name,"sha256":sha,"size":len(b),"rows":len(rows),"updatedAt":a["updated_at"],"columns":columns}))
    return result
def value(s,k):
    if s in ("","NA",None):return ""
    n=float(s)
    if not n.is_integer() or n<(-100 if k.endswith("_yards") else 0) or n>5000:raise ValueError("INVALID_STAT:"+k)
    return str(int(n))
def schedule_index(rows,year):
    result={}
    for r in rows:
        if r["season"]!=str(year) or r["game_type"]!="REG":continue
        gid=r["game_id"]
        if gid in result or r["home_team"]==r["away_team"]:raise ValueError("SCHEDULE_IDENTITY_CONFLICT")
        d=dt.date.fromisoformat(r["gameday"])
        complete=all(r[k] not in ("","NA",None) for k in ("home_score","away_score"))
        if complete:
            for k in ("home_score","away_score"):
                if not float(r[k]).is_integer() or float(r[k])<0:raise ValueError("INVALID_FINAL_SCORE")
        result[gid]={"week":int(r["week"]),"date":d,"home":r["home_team"],"away":r["away_team"],"complete":complete}
    if len(result)!=272:raise ValueError("REGULAR_SCHEDULE_NOT_272:"+str(len(result)))
    return result
def normalize(rows,schedule,year,cutoff):
    byweek=defaultdict(list)
    for gid,g in schedule.items():byweek[g["week"]].append((gid,g))
    accepted=[];seen=set();covered=defaultdict(set);withheld=Counter();positions=Counter();offense_action=0
    for r in rows:
        if r["season"]!=str(year):raise ValueError("PLAYER_SEASON_CONFLICT")
        if r["season_type"]!="REG":withheld["NON_REGULAR"]+=1;continue
        gid=r["game_id"];g=schedule.get(gid)
        if not g or int(r["week"])!=g["week"] or (r["team"],r["opponent_team"]) not in ((g["home"],g["away"]),(g["away"],g["home"])):raise ValueError("PLAYER_SCHEDULE_IDENTITY_CONFLICT:"+gid)
        if not g["complete"] or g["date"]>=cutoff:withheld["NOT_PRE_CUTOFF_FINAL"]+=1;continue
        pid=r["player_id"];name=r["player_display_name"] or r["player_name"]
        if not re.fullmatch(r"00-\d{7}",pid or "") or not name:withheld["UNVERIFIED_ID"]+=1;continue
        key=(pid,int(r["week"]))
        if key in seen:raise ValueError("DUPLICATE_PLAYER_WEEK:"+str(key))
        seen.add(key)
        vals={k:value(r[k],k) for k in STATS}
        if not any(v!="" for v in vals.values()):withheld["NO_SUPPORTED_STATS"]+=1;continue
        if any(vals[k]!="" and int(vals[k])>0 for k in ("attempts","carries","targets")):covered[gid].add(r["team"]);offense_action+=1
        positions[r.get("position") or "UNKNOWN"]+=1
        accepted.append((gid,dict(zip(FIELDS,(name,pid,r["team"],r["opponent_team"],str(year),r["week"],"REG",*(vals[k] for k in STATS))))))
    # Whole-week cutoff matches the Brain's weekly contract. A partially completed week is not promoted.
    latest=0
    for week in range(1,19):
        games=byweek[week]
        if not games or any(not g["complete"] or g["date"]>=cutoff or covered[gid]!={g["home"],g["away"]} for gid,g in games):break
        latest=week
    result=[r for gid,r in accepted if int(r["week"])<=latest]
    kept={gid for gid,r in accepted if int(r["week"])<=latest}
    report={"season":year,"latestCompleteWeek":latest,"games":len(kept),"rows":len(result),"teams":len({r["recent_team"] for r in result}),"players":len({r["player_id"] for r in result}),"lastDate":max(schedule[x]["date"] for x in kept).isoformat() if kept else None,"withheld":dict(withheld),"partialOrLaterWeekRows":len(accepted)-len(result),"sourceRowsWithPositiveOffensiveOpportunity":offense_action,"positions":dict(positions)}
    return result,report
def overlap(old,current):
    idx={(r["player_id"],r["week"]):r for r in current};counts=Counter()
    for r in old:
        if r["season"]!="2025" or r["season_type"]!="REG":continue
        counts["oldRows"]+=1
        b=idx.get((r["player_id"],r["week"]))
        if not b:counts["missingRows"]+=1;continue
        counts["matchedRows"]+=1
        if any(r[k]!=b[k] for k in ("recent_team","opponent_team")):counts["identityConflicts"]+=1;continue
        for k in STATS:
            a=value(r[k],k);v=b[k]
            if a=="":continue
            if v=="":counts["missingStats"]+=1
            elif a==v:counts["matchedStats"]+=1
            else:counts["valueConflicts"]+=1
    return {k:counts[k] for k in ("oldRows","matchedRows","missingRows","identityConflicts","matchedStats","missingStats","valueConflicts")}
def main(oldfile,out):
    a=acquire("stats_player",["stats_player_week_2025.csv","stats_player_week_2026.csv"])
    s=acquire("schedules",["games.csv"])["games.csv"]
    if reqs!=5:raise ValueError("REQUEST_COUNT_MISMATCH")
    cutoff=dt.datetime.now(ZoneInfo("America/New_York")).date()
    previous,p=normalize(a["stats_player_week_2025.csv"],schedule_index(s,2025),2025,cutoff)
    current,c=normalize(a["stats_player_week_2026.csv"],schedule_index(s,2026),2026,cutoff)
    with open(oldfile,newline="",encoding="utf-8-sig") as f:
        rd=csv.DictReader(f)
        if tuple(rd.fieldnames)!=FIELDS:raise ValueError("RETAINED_SCHEMA_CHANGED")
        old=list(rd)
    q=overlap(old,previous)
    print("NFL_CURRENT_COVERAGE",json.dumps({"prior":p,"current":c,"comparison":q,"requests":reqs,"paidRequests":0}))
    if p["latestCompleteWeek"]!=18 or c["latestCompleteWeek"]<15 or c["teams"]!=32 or c["games"]<200 or (cutoff-dt.date.fromisoformat(c["lastDate"])).days>14:raise ValueError("CURRENT_COVERAGE_GATE_FAILED")
    if q["oldRows"]<5000 or q["matchedRows"]<.98*q["oldRows"] or q["identityConflicts"] or q["matchedStats"]<50000 or q["valueConflicts"]>.005*(q["matchedStats"]+q["valueConflicts"]) or q["missingStats"]>.02*(q["matchedStats"]+q["missingStats"]):raise ValueError("SOURCE_OVERLAP_GATE_FAILED")
    assert all(int(r["season"])<2026 for r in old)
    with open(out,"w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=FIELDS,lineterminator="\n");w.writeheader();w.writerows(old);w.writerows(current)
    print("NFL_CURRENT_SOURCE_PASS",json.dumps({"current":c,"comparison":q,"combinedRawRows":len(old)+len(current),"sha256":hashlib.sha256(pathlib.Path(out).read_bytes()).hexdigest(),"requests":reqs,"paidRequests":0,"attribution":"nflverse CC BY 4.0; schedule data Lee Sharpe; upstream terms apply; private research only","individualSnapsVerified":False}))
if __name__=="__main__":main(sys.argv[1],sys.argv[2])
