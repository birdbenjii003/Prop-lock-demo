"""SportsDataverse CC BY 4.0 goalie box and schedule snapshots; exact digest and identity checks."""
import csv,hashlib,json,re,sys
from pathlib import Path
from collections import defaultdict,Counter
P=Path(__file__)
def integer(s):return int(s) if isinstance(s,str) and re.fullmatch(r"\d+",s) else None
def exact_id(s):return bool(re.fullmatch(r"[1-9]\d*",s or ""))
def parse_toi(s):
    if not re.fullmatch(r"\d{1,3}:[0-5]\d",s or ""):return None
    a,b=s.split(":");return int(a)*60+int(b)
def load(file,asset):
    b=file.read_bytes()
    if len(b)!=asset["size"] or "sha256:"+hashlib.sha256(b).hexdigest()!=asset["digest"]:raise ValueError("PUBLISHED_DIGEST_CONFLICT:"+file.name)
    with file.open(encoding="utf-8-sig",newline="") as f:return list(csv.DictReader(f))
def season(goalies,schedules,year):
    prefix=str(year-1)+"02";g={};duplicates=set();reasons=Counter()
    sfields={"game_id","game_date","home_team_abbr","away_team_abbr","game_state"}
    bfields={"game_id","home_away","team_id","team_abbrev","player_id","player_name","starter","toi","saves","shots_against","goals_against"}
    if not schedules or not sfields.issubset(schedules[0]):raise ValueError("SCHEDULE_SCHEMA:"+",".join(schedules[0] if schedules else []))
    if not goalies or not bfields.issubset(goalies[0]):raise ValueError("GOALIE_SCHEMA:"+",".join(goalies[0] if goalies else []))
    for s in schedules:
        gid=s["game_id"]
        if not re.fullmatch(prefix+r"\d{4}",gid) or s["game_state"] not in ("OFF","FINAL"):continue
        date=s["game_date"]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",date) or date[:4] not in (str(year-1),str(year)) or s["home_team_abbr"]==s["away_team_abbr"]:raise ValueError("SCHEDULE_IDENTITY")
        if gid in g:duplicates.add(gid)
        g[gid]=s
    if duplicates or not g:raise ValueError("SCHEDULE_DUPLICATE_OR_EMPTY")
    by=defaultdict(list)
    for r in goalies:
        if r["game_id"] in g:by[r["game_id"]].append(r)
    out=[];valid_games=0
    for gid,s in g.items():
        raw=by[gid]
        if not raw:reasons["NO_BOX"]+=1;continue
        sides=defaultdict(set);seen=set();bad=False
        for r in raw:
            side=r["home_away"]
            if side not in ("home","away") or r["team_abbrev"]!=s[side+"_team_abbr"] or not exact_id(r["team_id"]) or not exact_id(r["player_id"]) or r["player_id"] in seen:
                bad=True;break
            seen.add(r["player_id"]);sides[side].add(r["team_id"])
        if bad or set(sides)!={"home","away"} or any(len(x)!=1 for x in sides.values()) or sides["home"]==sides["away"]:
            reasons["GAME_TEAM_PLAYER_CONFLICT"]+=1;continue
        ids={side:next(iter(v)) for side,v in sides.items()}
        valid_games+=1
        for r in raw:
            seconds=parse_toi(r["toi"])
            if seconds==0:reasons["NO_ICE_TIME"]+=1;continue
            start=r["starter"].strip().lower()
            stat={k:integer(r[c]) for k,c in [("saves","saves"),("shotsAgainst","shots_against"),("goalsAgainst","goals_against")]}
            if seconds is None or seconds<=0 or seconds>3900 or start not in ("true","false") or any(v is None for v in stat.values()) or stat["saves"]+stat["goalsAgainst"]!=stat["shotsAgainst"]:
                reasons["INVALID_ROLE_TOI_OR_COUNTS"]+=1;continue
            if not r["player_name"].strip():reasons["MISSING_NAME"]+=1;continue
            side=r["home_away"]
            out.append({"sport":"NHL","playerKey":"nhl:"+r["player_id"],"playerId":int(r["player_id"]),"name":r["player_name"],"role":"GOALIE","goalieRole":"STARTER" if start=="true" else "RELIEVER","gameId":gid,"date":s["game_date"],"team":ids[side],"opp":ids["home" if side=="away" else "away"],"seconds":seconds,"stats":stat})
    relief=[r for r in out if r["goalieRole"]=="RELIEVER"];groups=Counter((r["playerKey"],r["team"]) for r in relief)
    report={"season":year,"finalScheduleGames":len(g),"matchedBoxGames":valid_games,"goalieRows":len(out),"reliefRows":len(relief),"reliefPlayers":len(set(r["playerKey"] for r in relief)),"maxSameTeamReliefAppearances":max(groups.values(),default=0),"fivePriorUpperBoundBeforeDateAndGapGates":sum(max(0,n-5) for n in groups.values()),"withheld":dict(reasons)}
    return out,report
def main():
    root=Path(sys.argv[1]);assets=json.loads(P.with_suffix(".json").read_text());files={x["name"]:load(root/x["name"],x) for x in assets}
    allrows=[];reports=[]
    for y in range(2010,2027):
        try:
            rows,r=season(files[f"goalie_box_{y}.csv"],files[f"nhl_schedule_{y}.csv"],y);allrows+=rows;reports.append(r)
        except ValueError as e:
            reports.append({"season":y,"status":"SOURCE_WITHHELD","reason":str(e)[:240]})
    if not allrows or not any(x.get('season')==2026 and x.get('matchedBoxGames')==1312 for x in reports):raise ValueError('REQUIRED_CURRENT_SEASON_NOT_VERIFIED')
    Path(sys.argv[2]).write_text(json.dumps({"rows":allrows,"reports":reports,"source":"SportsDataverse fastRhockey goalie box and schedule archives (CC BY 4.0, upstream NHL)"}))
if __name__=="__main__":main()
