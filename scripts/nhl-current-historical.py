"""Collect bounded NHL private historical research with existing validated source parser.
Existing 2025-26 files are reused only after their original published digest checks.
2026-27 metadata uses the workflow's read-only GitHub token, never asset redirects.
"""
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import runpy
import sys
import urllib.request
from collections import Counter, defaultdict

BASE="https://api.github.com/repos/sportsdataverse/sportsdataverse-data/releases/tags/"
DOWNLOAD="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"
TAGS={"nhl_skater_boxscores":"skater_box_","nhl_goalie_boxscores":"goalie_box_","nhl_schedules":"nhl_schedule_"}
module=runpy.run_path(str(pathlib.Path(__file__).with_name("nhl-trait-history-depth.py")))
requests=0
def get(url,limit,metadata=False):
    global requests
    requests+=1
    if requests>9:raise ValueError("REQUEST_BUDGET_EXCEEDED")
    req=urllib.request.Request(url,headers={"User-Agent":"PropLock historical research/1.0","Accept":"*/*"})
    token=os.environ.get("GITHUB_TOKEN")
    if metadata and token:req.add_unredirected_header("Authorization","Bearer "+token)
    with urllib.request.urlopen(req,timeout=60) as r:raw=r.read(limit+1)
    if len(raw)>limit:raise ValueError("ASSET_SIZE_EXCEEDED")
    return raw

def acquire(root,tag,year):
    name=TAGS[tag]+str(year)+".csv"
    expected=DOWNLOAD+tag+"/"+name
    meta=json.loads((root/(tag+".json")).read_text())
    a=[x for x in meta["assets"] if x["name"]==name]
    if meta.get("tag_name")!=tag or len(a)!=1 or a[0].get("browser_download_url")!=expected or not re.fullmatch(r"sha256:[0-9a-f]{64}",a[0].get("digest") or "") or not 0<a[0]["size"]<=30_000_000:
        raise ValueError("UNVERIFIED_ASSET:"+name)
    f=root/name
    if not f.exists():f.write_bytes(get(expected,30_000_000))
    return module["b"]["load"](f,a[0]),{"name":name,"sha256":a[0]["digest"][7:],"size":a[0]["size"]}

def run(old,root,out):
    root.mkdir(parents=True,exist_ok=True)
    today=dt.datetime.now(dt.timezone.utc).date()
    reports=[];allrows=[]
    # Reuse already verified release metadata for completed 2025-26.
    reuse=all((old/(tag+".json")).is_file() and (old/(prefix+"2026.csv")).is_file() for tag,prefix in TAGS.items())
    for tag in TAGS:
        if not (root/(tag+".json")).is_file(): (root/(tag+".json")).write_bytes(get(BASE+tag,2_000_000,True))
    for year in (2026,2027):
        folder=old if year==2026 and reuse else root
        sk,ka=acquire(folder,"nhl_skater_boxscores",year)
        go,ga=acquire(folder,"nhl_goalie_boxscores",year)
        sc,sa=acquire(folder,"nhl_schedules",year)
        # Count all completed regular season schedule identities, not just games with boxes.
        final=[s for s in sc if re.fullmatch(str(year-1)+r"02\d{4}",s["game_id"]) and s["game_state"] in ("OFF","FINAL")]
        if len({s["game_id"] for s in final})!=len(final):raise ValueError("DUPLICATE_SCHEDULE")
        if year==2026 and len(final)!=1312 or year==2027 and not 300<=len(final)<=1312:raise ValueError("INCOMPLETE_SCHEDULE:"+str(year)+":"+str(len(final)))
        last=max(dt.date.fromisoformat(s["game_date"]) for s in final)
        if year==2027 and not 0<=(today-last).days<=3:raise ValueError("CURRENT_SEASON_STALE_OR_FUTURE:"+str(last))
        skater,sreport=module["skater_rows"](sk,sc,year,len(final))
        goalie,greport=module["b"]["season"](go,sc,year)
        if greport["matchedBoxGames"]!=len(final):raise ValueError("GOALIE_BOX_COVERAGE_GAP:"+str(year))
        # Reconcile goalie team and home/away using independently parsed skater identities.
        sides={(r["gameId"],r["team"]):(r["opp"],r["venueSide"]) for r in skater}
        for r in goalie:
            side=sides.get((r["gameId"],r["team"]))
            if not side or side[0]!=r["opp"]:raise ValueError("CROSS_ROLE_TEAM_CONFLICT:"+r["gameId"])
            r["position"]="G";r["venueSide"]=side[1]
        rows=skater+goalie
        game_roles=defaultdict(set)
        for r in rows:
            if not r["name"].strip():raise ValueError("MISSING_PLAYER_NAME")
            if dt.date.fromisoformat(r["date"])>today:raise ValueError("FUTURE_FINAL_GAME")
            game_roles[r["gameId"]].add((r["team"],r["role"]))
        if len(game_roles)!=len(final) or len({r["team"] for r in rows})!=32:raise ValueError("LEAGUE_COVERAGE_GAP")
        if len({(r["playerKey"],r["gameId"]) for r in rows})!=len(rows):raise ValueError("DUPLICATE_PLAYER_GAME")
        # Missing team-role slots are evaluated against 2 team-games per game.
        # Every missing slot must be a goalie source discrepancy, not a missing
        # box or an invented zero. The raw goalie parser already checked both identities.
        raw_goalies=defaultdict(list)
        for r in go:raw_goalies[(r["game_id"],r["team_id"])].append(r)
        gaps=[]
        for gid,observed in game_roles.items():
            teams={team for team,role in observed if role=="SKATER"}
            if len(teams)!=2:raise ValueError("SKATER_TEAM_EVIDENCE_GAP:"+gid)
            for team in teams:
                if (team,"GOALIE") in observed:continue
                bad=[]
                for r in raw_goalies[(gid,team)]:
                    seconds=module["b"]["parse_toi"](r["toi"])
                    if seconds==0:continue
                    stat=[module["b"]["integer"](r[k]) for k in ("saves","shots_against","goals_against")]
                    invalid=seconds is None or not 0<seconds<=3900 or r["starter"].strip().lower() not in ("true","false") or any(v is None for v in stat) or stat[0]+stat[2]!=stat[1]
                    if not invalid:raise ValueError("UNEXPLAINED_MISSING_VALID_GOALIE:"+gid)
                    bad.append({"playerId":r["player_id"],"reason":"INVALID_ROLE_TOI_OR_COUNTS"})
                if not bad:raise ValueError("UNEXPLAINED_MISSING_GOALIE_TEAM:"+gid)
                gaps.append({"gameId":gid,"team":team,"withheld":bad})
        deficient=len({g["gameId"] for g in gaps})
        print("NHL_CURRENT_ROLE_GAP_DIAGNOSTIC",json.dumps({"year":year,"missingTeamRoleSlots":len(gaps),"teamGames":2*len(final),"gaps":gaps}))
        if len(gaps)>max(4,int(2*len(final)*.01)):raise ValueError("EXCESS_EXPLAINED_ROLE_COVERAGE_GAPS:"+str(year)+":"+str(len(gaps)))
        reports.append({"season":year,"completedGames":len(final),"rows":len(rows),"skaters":sreport,"goalies":greport,"teams":32,"lastDate":str(last),"partialRoleGames":deficient,"missingTeamRoleSlots":len(gaps),"roleGaps":gaps,"assets":[ka,ga,sa]})
        allrows.extend(rows)
    allrows.sort(key=lambda r:(r["date"],r["gameId"],r["playerKey"]))
    result={"schemaVersion":1,"source":"SPORTSDATAVERSE_NHL_CURRENT_HISTORICAL","attribution":"SportsDataverse fastRhockey, CC BY 4.0; upstream NHL","reports":reports,"rows":allrows}
    out.parent.mkdir(parents=True,exist_ok=True)
    tmp=out.with_suffix(".tmp");tmp.write_text(json.dumps(result,separators=(",",":")));tmp.replace(out)
    print("NHL_CURRENT_SOURCE_VALIDATED",json.dumps({"reports":reports,"rows":len(allrows),"sha256":hashlib.sha256(out.read_bytes()).hexdigest(),"requests":requests,"reusedCompletedSeason":reuse,"paidRequests":0}))

if __name__=="__main__":
    run(*(pathlib.Path(x) for x in sys.argv[1:4]))
