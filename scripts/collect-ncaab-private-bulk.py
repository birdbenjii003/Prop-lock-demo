#!/usr/bin/env python3
"""Private season-level NCAAB validation. Never publish raw or normalized data."""
import csv,datetime as dt,hashlib,io,json,math,os,pathlib,re,sys,urllib.request
from collections import Counter,defaultdict
from zoneinfo import ZoneInfo
SOURCE="sportsdataverse/sportsdataverse-data"
TAGS={"player":"espn_mens_college_basketball_player_boxscores","team":"espn_mens_college_basketball_team_boxscores","schedule":"espn_mens_college_basketball_schedules"}
PREFIX={"player":"player_box","team":"team_box","schedule":"mbb_schedule"}
EAST=ZoneInfo("America/New_York")
STAT={"points":"points","rebounds":"rebounds","assists":"assists","threes":"three_point_field_goals_made","steals":"steals","blocks":"blocks","turnovers":"turnovers"}
SHOOT={"fgMade":"field_goals_made","fgAttempts":"field_goals_attempted","threeMade":"three_point_field_goals_made","threeAttempts":"three_point_field_goals_attempted","ftMade":"free_throws_made","ftAttempts":"free_throws_attempted"}
COMP={"Points":["points"],"Rebounds":["rebounds"],"Assists":["assists"],"Three Pointers Made":["threes"],"Steals":["steals"],"Blocks":["blocks"],"Turnovers":["turnovers"],"Points + Rebounds + Assists":["points","rebounds","assists"],"Points + Rebounds":["points","rebounds"],"Points + Assists":["points","assists"],"Rebounds + Assists":["rebounds","assists"]}
reqs=0
def get(url,limit,metadata=False):
    global reqs
    reqs+=1
    if reqs>9:raise ValueError("REQUEST_LIMIT")
    req=urllib.request.Request(url,headers={"User-Agent":"PropLock private historical validation/1.0","Accept":"*/*"})
    if metadata and os.environ.get("GITHUB_TOKEN"):req.add_unredirected_header("Authorization","Bearer "+os.environ["GITHUB_TOKEN"])
    with urllib.request.urlopen(req,timeout=90) as r:b=r.read(limit+1)
    if len(b)>limit:raise ValueError("ASSET_TOO_LARGE")
    return b
def clean(x):
    return None if x in (None,"","NA","NaN","null") else x
def num(x,maxval=300):
    x=clean(x)
    if x is None or not re.fullmatch(r"\d+(?:\.0+)?",str(x)):return None
    n=int(str(x).split(".")[0])
    return n if n<=maxval else None
def ident(x):
    n=num(x,10**10)
    return str(n) if n else None
def flag(x):
    s=str(x).lower()
    return True if s in ("true","1") else False if s in ("false","0") else None
def minutes(x):
    x=clean(x)
    if x is None:return None
    try:
        if ":" in x:
            a,b=x.split(":");v=int(a)+int(b)/60
            if not 0<=int(b)<60:return None
        else:v=float(x)
        return v if math.isfinite(v) and v>0 else None
    except (ValueError,TypeError):return None
def tip(r):
    for k in ("date","game_date_time","start_date"):
        v=clean(r.get(k))
        if not v or len(v)<16:continue
        try:
            t=dt.datetime.fromisoformat(v.replace("Z","+00:00"))
            if t.tzinfo is None:
                if k!="game_date_time":continue
                t=t.replace(tzinfo=EAST)
            return t.astimezone(dt.timezone.utc)
        except ValueError:continue
    return None
def linescore(x,periods,score):
    if not x:return False
    parts=re.findall(r"\d+",x)
    return len(parts)==periods and sum(map(int,parts))==score
def table(raw,kind):
    rd=csv.DictReader(io.TextIOWrapper(io.BytesIO(raw),encoding="utf-8-sig",newline=""))
    if not rd.fieldnames or len(rd.fieldnames)!=len(set(rd.fieldnames)):raise ValueError("CSV_SCHEMA:"+kind)
    required=({"game_id","season","home_id","away_id","status_type_name","status_type_completed","home_score","away_score","status_period"} if kind=="schedule" else {"game_id","season","team_id","opponent_team_id","team_score","opponent_team_score",*(STAT.values() if kind=="player" else ["total_rebounds","assists","three_point_field_goals_made","steals","blocks","turnovers"])}|({"athlete_id","athlete_display_name","minutes","did_not_play",*SHOOT.values()} if kind=="player" else set()))
    missing=required-set(rd.fieldnames)
    if missing:raise ValueError("CSV_COLUMNS_MISSING:"+kind+":"+str(sorted(missing))+":"+str(rd.fieldnames))
    for r in rd:
        if None in r:raise ValueError("CSV_ROW_WIDTH")
        yield r
def assets():
    out={2026:{},2027:{}};manifest={}
    for k,tag in TAGS.items():
        meta=json.loads(get(f"https://api.github.com/repos/{SOURCE}/releases/tags/{tag}",4_000_000,True))
        if meta.get("tag_name")!=tag:raise ValueError("RELEASE_TAG_MISMATCH")
        for y in out:
            name=f"{PREFIX[k]}_{y}.csv";matches=[a for a in meta["assets"] if a["name"]==name]
            if len(matches)!=1:raise ValueError("ASSET_NOT_UNIQUE:"+name+":"+str([a["name"] for a in meta["assets"] if str(y) in a["name"]]))
            a=matches[0];url=f"https://github.com/{SOURCE}/releases/download/{tag}/{name}"
            if a["browser_download_url"]!=url or not re.fullmatch(r"sha256:[0-9a-f]{64}",a.get("digest") or "") or not 0<a["size"]<=180_000_000:raise ValueError("ASSET_METADATA:"+name)
            raw=get(url,a["size"]);sha=hashlib.sha256(raw).hexdigest()
            if len(raw)!=a["size"] or sha!=a["digest"][7:]:raise ValueError("ASSET_DIGEST:"+name)
            out[y][k]=raw;manifest[name]={"sha256":sha,"size":len(raw),"updatedAt":a["updated_at"]}
            print("NCAAB_BULK_ASSET",json.dumps({"name":name,**manifest[name]}),flush=True)
    return out,manifest
def normalize(raw,year,cutoff):
    games={};seen=set();withheld=Counter();finals=0;status=Counter()
    for r in table(raw["schedule"],"schedule"):
        if num(r["season"],2100)!=year:raise ValueError("SCHEDULE_SEASON")
        gid=ident(r["game_id"])
        if not gid or gid in seen:raise ValueError("DUPLICATE_SCHEDULE_ID:"+str(gid))
        seen.add(gid);status[r["status_type_name"]]+=1
        if r["status_type_name"]!="STATUS_FINAL" or flag(r["status_type_completed"]) is not True:continue
        finals+=1;h,a=ident(r["home_id"]),ident(r["away_id"]);hs,as_=num(r["home_score"]),num(r["away_score"]);t=tip(r);p=num(r["status_period"],12)
        if not t or t.astimezone(EAST).date()>=cutoff:withheld["SCHEDULE_NOT_PRE_CUTOFF_OR_TIP_MISSING"]+=1;continue
        date=t.astimezone(EAST).date().isoformat()
        if not dt.date(year-1,8,1)<=dt.date.fromisoformat(date)<=dt.date(year,7,31) or not h or not a or h==a or hs is None or as_ is None or hs==as_ or p is None or p<2:withheld["FINAL_SCHEDULE_FIELDS_INVALID"]+=1;continue
        if clean(r.get("game_date")) and r["game_date"]!=date:withheld["SCHEDULE_LOCAL_DATE_CONFLICT"]+=1;continue
        margin=linescore(r.get("home_linescores"),p,hs) and linescore(r.get("away_linescores"),p,as_)
        games[gid]={"id":gid,"date":date,"start":t.isoformat(timespec="milliseconds").replace("+00:00","Z"),"home":h,"away":a,"periods":p,"neutralSite":flag(r.get("neutral_site")),"scores":{h:hs,a:as_},"marginVerified":bool(margin)}
    print("NCAAB_BULK_SCHEDULE",json.dumps({"year":year,"statuses":status,"finals":finals,"eligible":len(games),"withheld":withheld}),flush=True)
    rows=defaultdict(list);official={};identity=set();bad_games=set()
    def link(r,g):
        t,o=ident(r["team_id"]),ident(r["opponent_team_id"])
        if num(r["season"],2100)!=year or (t,o) not in [(g["home"],g["away"]),(g["away"],g["home"])] or num(r["team_score"])!=g["scores"][t] or num(r["opponent_team_score"])!=g["scores"][o]:return None,None
        if clean(r.get("game_date")) and r["game_date"]!=g["date"]:return None,None
        side=clean(r.get("home_away") or r.get("team_home_away"))
        if side and side!=("home" if t==g["home"] else "away"):return None,None
        return t,o
    for r in table(raw["player"],"player"):
        gid=ident(r["game_id"]);g=games.get(gid)
        if not g:withheld["PLAYER_OUTSIDE_ELIGIBLE_SCHEDULE"]+=1;continue
        t,o=link(r,g)
        if not t:bad_games.add(gid);withheld["PLAYER_GAME_IDENTITY_CONFLICT"]+=1;continue
        if flag(r["did_not_play"]) is True:withheld["DID_NOT_PLAY"]+=1;continue
        pid=ident(r["athlete_id"]);name=clean(r["athlete_display_name"]);m=minutes(r["minutes"])
        if not pid or not name:withheld["PLAYER_ID_MISSING"]+=1;continue
        if (gid,pid) in identity:bad_games.add(gid);withheld["DUPLICATE_PLAYER_GAME"]+=1;continue
        identity.add((gid,pid))
        stats={k:num(r[v],250) for k,v in STAT.items()};shoot={k:num(r[v],250) for k,v in SHOOT.items()}
        if not m or m>40+5*(g["periods"]-2):withheld["MINUTES_UNVERIFIED"]+=1;continue
        if None in stats.values() or None in shoot.values():withheld["STATS_MISSING"]+=1;continue
        fg,fa,th,ta,ft,fta=shoot.values()
        if fg>fa or th>ta or ft>fta or th>fg or ta>fa or fg-th>fa-ta or stats["points"]!=2*fg+th+ft:withheld["SHOOTING_IDENTITY_UNVERIFIED"]+=1;continue
        row={"sport":"NCAAB","provider":"ESPN","playerId":pid,"playerKey":"ncaab:espn:"+pid,"name":name,"gameId":gid,"date":g["date"],"start":g["start"],"neutralSite":g["neutralSite"],"team":t,"opponent":o,"venueSide":"home" if t==g["home"] else "away","completed":True,"gamePeriods":g["periods"],"finalMargin":g["scores"][t]-g["scores"][o] if g["marginVerified"] else None,"minutes":m,**stats,"shooting":shoot}
        rows[gid].append(row)
    for r in table(raw["team"],"team"):
        gid=ident(r["game_id"]);g=games.get(gid)
        if not g:continue
        t,o=link(r,g)
        if not t or (gid,t) in official:bad_games.add(gid);withheld["TEAM_GAME_IDENTITY_CONFLICT"]+=1;continue
        official[gid,t]={"points":g["scores"][t],"rebounds":num(r["total_rebounds"]),"assists":num(r["assists"]),"threes":num(r["three_point_field_goals_made"]),"steals":num(r["steals"]),"blocks":num(r["blocks"]),"turnovers":num(r["turnovers"])}
    accepted=[];outgames=[];evidence=[];missing=Counter();examples=[];checks_total=Counter()
    for gid,g in games.items():
        rr=rows.get(gid,[]);counts=Counter(r["team"] for r in rr)
        reason="IDENTITY_CONFLICT" if gid in bad_games else "PLAYER_COVERAGE_GAP" if min(counts[g["home"]],counts[g["away"]])<5 else "TEAM_BOX_COVERAGE_GAP" if any((gid,t) not in official for t in [g["home"],g["away"]]) else None
        if reason:
            missing[reason]+=1
            if len(examples)<12:examples.append({"gameId":gid,"reason":reason})
            continue
        ts=[]
        for t in (g["home"],g["away"]):
            xs=[r for r in rr if r["team"]==t];v=official[gid,t];obs={k:sum(r[k] for r in xs) for k in STAT};checks={}
            for label,ks in COMP.items():
                avail=all(v[k] is not None for k in ks);match=avail and all(v[k]==obs[k] for k in ks);state="MATCH" if match else "DIFFERENCE" if avail else "SOURCE_UNAVAILABLE"
                checks[label]={"status":state,"observed":sum(obs[k] for k in ks),"source":sum(v[k] for k in ks) if avail else None};checks_total[state]+=1
            ts.append({"team":t,"scoreConflict":False,"checks":checks})
        accepted.extend(rr);outgames.append({k:v for k,v in g.items() if k not in ("scores","marginVerified")});evidence.append([gid,{"status":"RECONCILED","teams":ts,"date":g["date"]}])
    report={"season":year,"finalScheduleGames":finals,"eligibleScheduleGames":len(games),"games":len(outgames),"rows":len(accepted),"teams":len({r["team"] for r in accepted}),"players":len({r["playerKey"] for r in accepted}),"lastDate":max((g["date"] for g in outgames),default=None),"withheld":dict(withheld),"missingGames":dict(missing),"missingExamples":examples,"teamChecks":dict(checks_total)}
    return accepted,outgames,evidence,report
def main(out):
    raw,manifest=assets()
    cutoff=dt.datetime.now(EAST).date()
    rows=[];games=[];evidence=[];coverage=[]
    for y,d in raw.items():
        rr,g,e,c=normalize(d,y,cutoff);rows.extend(rr);games.extend(g);evidence.extend(e);coverage.append(c)
        print("NCAAB_BULK_COVERAGE",json.dumps(c),flush=True)
    if reqs!=9:raise ValueError("REQUEST_BUDGET")
    for c in coverage:
        if c["games"]<(.94*c["eligibleScheduleGames"]) or c["games"]<(5000 if c["season"]==2026 else 1500) or c["teams"]<350:raise ValueError("BULK_COVERAGE_INSUFFICIENT")
    if (cutoff-dt.date.fromisoformat(coverage[-1]["lastDate"])).days>10:raise ValueError("BULK_SOURCE_STALE")
    if len({g["id"] for g in games})!=len(games) or len({(r["gameId"],r["playerKey"]) for r in rows})!=len(rows):raise ValueError("CROSS_SEASON_DUPLICATE")
    snapshot={"schemaVersion":1,"source":"SPORTSDATAVERSE_ESPN_NCAAB_PRIVATE","attribution":"Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; upstream ESPN terms separately apply. Private research only.","cutoff":cutoff.isoformat(),"assets":manifest,"coverage":coverage,"rows":rows,"games":games,"teamEvidence":evidence}
    with open(out,"w",encoding="utf-8") as f:json.dump(snapshot,f,separators=(",",":"),ensure_ascii=False)
    sha=hashlib.file_digest(open(out,"rb"),"sha256").hexdigest()
    print("NCAAB_BULK_NORMALIZED",json.dumps({"sha256":sha,"coverage":coverage,"rows":len(rows),"games":len(games),"requests":reqs,"paidRequests":0}),flush=True)
if __name__=="__main__":main(sys.argv[1])
