"""Validate two seasons of SportsDataverse NHL boxes. No player outcomes promoted."""
import json,runpy,sys,re
from pathlib import Path
from collections import defaultdict,Counter
from datetime import date
base=Path(__file__).with_name("nhl-relief-bulk-evidence-v2.py")
b=runpy.run_path(str(base))
pinned=json.loads(base.with_suffix(".json").read_text())
fields={"goals":"goals","assists":"assists","points":"points","shots":"shots_on_goal","hits":"hits","blockedShots":"blocked_shots","penaltyMinutes":"pim","powerPlayGoals":"power_play_goals"}
def skater_rows(raw,schedules,year,expected_games=1312):
    prefix=str(year-1)+"02"
    games={}
    for s in schedules:
        gid=s["game_id"]
        if not re.fullmatch(prefix+r"\d{4}",gid) or s["game_state"] not in ("OFF","FINAL"):continue
        if gid in games or s["home_team_abbr"]==s["away_team_abbr"]:raise ValueError("SCHEDULE_CONFLICT")
        date.fromisoformat(s["game_date"]);games[gid]=s
    if len(games)!=expected_games:raise ValueError("EXPECTED_SCHEDULE_COVERAGE_REQUIRED")
    required={"game_id","home_away","team_id","team_abbrev","player_id","player_name","position","toi",*fields.values()}
    if not raw or not required.issubset(raw[0]):raise ValueError("SKATER_SCHEMA:"+",".join(raw[0] if raw else []))
    by=defaultdict(list)
    for r in raw:
        if r["game_id"] in games:by[r["game_id"]].append(r)
    out=[];withheld=Counter()
    for gid,s in games.items():
        group=by[gid];sides=defaultdict(set);seen=set()
        for r in group:
            side=r["home_away"]
            if side not in ("home","away") or r["team_abbrev"]!=s[side+"_team_abbr"] or not b["exact_id"](r["team_id"]) or not b["exact_id"](r["player_id"]) or r["player_id"] in seen:raise ValueError("SKATER_IDENTITY_CONFLICT:"+gid)
            seen.add(r["player_id"]);sides[side].add(r["team_id"])
        if set(sides)!={"home","away"} or any(len(v)!=1 for v in sides.values()) or sides["home"]==sides["away"]:raise ValueError("MISSING_SKATER_TEAM:"+gid)
        ids={k:next(iter(v)) for k,v in sides.items()}
        for r in group:
            seconds=b["parse_toi"](r["toi"]);stats={k:b["integer"](r[v]) for k,v in fields.items()}
            if seconds==0:withheld["NO_ICE_TIME"]+=1;continue
            if seconds is None or not 0<seconds<=3900 or any(v is None for v in stats.values()) or stats["points"]!=stats["goals"]+stats["assists"] or stats["goals"]>stats["shots"] or stats["powerPlayGoals"]>stats["goals"]:withheld["INVALID_BOX_COUNTS"]+=1;continue
            pos=r["position"]
            if pos not in ("C","L","R","D"):withheld["UNSUPPORTED_POSITION"]+=1;continue
            side=r["home_away"]
            out.append({"sport":"NHL","playerKey":"nhl:"+r["player_id"],"playerId":int(r["player_id"]),"name":r["player_name"],"role":"SKATER","position":pos,"goalieRole":None,"gameId":gid,"date":s["game_date"],"team":ids[side],"opp":ids["away" if side=="home" else "home"],"venueSide":side,"seconds":seconds,"stats":stats})
    return out,{"games":len(games),"rows":len(out),"withheld":dict(withheld)}
def published(root,tag,name):
    meta=json.loads((root/(tag+".json")).read_text())
    if meta.get("tag_name")!=tag:raise ValueError("WRONG_RELEASE:"+tag)
    a=[x for x in meta["assets"] if x["name"]==name]
    if len(a)!=1 or not re.fullmatch(r"sha256:[0-9a-f]{64}",a[0].get("digest") or "") or a[0].get("browser_download_url")!="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/"+tag+"/"+name:raise ValueError("UNVERIFIED_ASSET:"+name)
    old=next((x["digest"] for x in pinned if x["name"]==name),None)
    return b["load"](root/name,a[0]),{"name":name,"publishedDigest":a[0]["digest"],"previousPinnedDigest":old,"changed":old is not None and old!=a[0]["digest"]}
def main():
    root=Path(sys.argv[1]);out=[];reports=[]
    for year in (2025,2026):
        gr,gd=published(root,"nhl_goalie_boxscores",f"goalie_box_{year}.csv")
        sr,sd=published(root,"nhl_schedules",f"nhl_schedule_{year}.csv")
        raw,kd=published(root,"nhl_skater_boxscores",f"skater_box_{year}.csv")
        sk,report=skater_rows(raw,sr,year)
        goalies,g=b["season"](gr,sr,year)
        if g["matchedBoxGames"]!=1312:raise ValueError("GOALIE_SCHEDULE_INCOMPLETE")
        for r in goalies:r["position"]="G"
        out+=sk+goalies;reports.append({"year":year,"skater":report,"goalie":g,"assets":[gd,sd,kd]})
    Path(sys.argv[2]).write_text(json.dumps({"rows":out,"reports":reports}))
if __name__=="__main__":main()
