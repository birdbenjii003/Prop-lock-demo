#!/usr/bin/env python3
"""Bounded SportsDataverse release loader for private research; no public retention."""
import argparse, collections, csv, datetime as dt, hashlib, io, json, math, os, pathlib, re, tempfile, urllib.request
SOURCE="sportsdataverse/sportsdataverse-data"
LICENSE="Data: SportsDataverse (sportsdataverse.org), CC BY 4.0. https://github.com/sportsdataverse/sportsdataverse-data; https://creativecommons.org/licenses/by/4.0/"
POLICY="Compilation license only; upstream provider terms separately apply. Private research only; no redistribution or public raw-data cache."
TEAMS=set("ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS".split())
ALIASES={"GS":"GSW","NY":"NYK","NO":"NOP","SA":"SAS","UTAH":"UTA","WSH":"WAS","BRK":"BKN","PHO":"PHX"}
FIELDS={"points":"points","rebounds":"rebounds","assists":"assists","threes":"three_point_field_goals_made","steals":"steals","blocks":"blocks","turnovers":"turnovers"}
TAGS={"box":"espn_nba_player_boxscores","schedule":"espn_nba_schedules"}

def fetch(url,limit):
    req=urllib.request.Request(url,headers={"User-Agent":"PropLock private research/1.0","Accept":"*/*"})
    # Authenticate only canonical GitHub API metadata requests. Never forward
    # the token to release assets, redirects, logs, or retained data.
    token=os.environ.get("GITHUB_TOKEN")
    if token and url in {f"https://api.github.com/repos/{SOURCE}/releases/tags/{tag}" for tag in TAGS.values()}:
        req.add_unredirected_header("Authorization","Bearer "+token)
    with urllib.request.urlopen(req,timeout=60) as res:raw=res.read(limit+1)
    if len(raw)>limit:raise ValueError("Source exceeds size bound")
    return raw

def assets(kind):
    tag=TAGS[kind]
    meta=json.loads(fetch(f"https://api.github.com/repos/{SOURCE}/releases/tags/{tag}",2_000_000))
    result={}
    for season in (2026,2027):
        name=("player_box_" if kind=="box" else "nba_schedule_")+str(season)+".csv"
        expected=f"https://github.com/{SOURCE}/releases/download/{tag}/{name}"
        matches=[x for x in meta["assets"] if x["name"]==name]
        if len(matches)!=1:raise ValueError("Release file unavailable "+name)
        a=matches[0]
        if a["browser_download_url"]!=expected or not re.fullmatch(r"sha256:[0-9a-f]{64}",a.get("digest") or "") or not 0<a["size"]<=30_000_000:raise ValueError("Release asset metadata invalid "+name)
        raw=fetch(expected,30_000_000)
        digest=hashlib.sha256(raw).hexdigest()
        if len(raw)!=a["size"] or digest!=a["digest"][7:]:raise ValueError("Asset changed or digest mismatch "+name)
        result[season]=(raw,{"url":expected,"size":len(raw),"sha256":digest,"updatedAt":a["updated_at"]})
    return result

def table(raw,required,kind):
    r=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    missing=set(required)-set(r.fieldnames or [])
    if missing:raise ValueError(f"Missing {kind} columns {sorted(missing)}; available={r.fieldnames}")
    yield from r

def team(s):
    t=ALIASES.get(s,s)
    if t not in TEAMS:raise ValueError("Unknown team abbreviation "+repr(s))
    return t

def flag(v):
    if v.lower() in ("true","1"):return True
    if v.lower() in ("false","0"):return False
    raise ValueError("Missing boolean flag")

def id(v):
    if not re.fullmatch(r"[0-9]+(?:\.0+)?",v) or int(v.split(".")[0])<=0:raise ValueError("Invalid numeric identity")
    return str(int(v.split(".")[0]))

def count(v):
    if not re.fullmatch(r"[0-9]+(?:\.0+)?",v):raise ValueError("Invalid count")
    n=int(float(v))
    if n>200:raise ValueError("Count out of range")
    return n

def minutes(v):
    if re.fullmatch(r"[0-9]+:[0-5][0-9]",v):
        a,b=map(int,v.split(":"));n=a+b/60
    elif re.fullmatch(r"[0-9]+(?:\.[0-9]+)?",v):n=float(v)
    else:raise ValueError("Invalid minutes")
    if not math.isfinite(n) or not 0<n<=100:raise ValueError("No valid minutes")
    return n

def date(v,season):
    d=dt.date.fromisoformat(v)
    if not dt.date(season-1,10,1)<=d<=dt.date(season,7,1):raise ValueError("Date outside NBA season")
    return d.isoformat()

def normalize(box,schedules,season):
    games={};seen=set();skips=collections.Counter()
    required=["game_id","season","season_type","game_date","status_type_completed","status_type_name","home_abbreviation","away_abbreviation"]
    for r in table(schedules,required,"schedule"):
        if r["season"]!=str(season) or r["season_type"]!="2":continue
        try:final=flag(r["status_type_completed"])
        except ValueError:skips["UNKNOWN_COMPLETION"]+=1;continue
        if not final or r["status_type_name"] not in ("STATUS_FINAL","STATUS_FINAL_OVERTIME"):continue
        # A regular-season labeled cup championship must not enter regular history.
        words=" ".join(str(r.get(k,"")) for k in ("name","short_name","notes_headline","notes","game_name","game_short_name")).lower()
        if ("nba cup" in words or "in-season tournament" in words) and ("championship" in words or "nba cup final" in words or "in-season tournament final" in words):
            skips["CUP_FINAL_EXCLUDED"]+=1;continue
        # NBA's 2026 All-Star mini-tournament is not regular-season play.
        if season==2026 and r["game_date"]=="2026-02-15" and {r["home_abbreviation"],r["away_abbreviation"]} <= {"STARS","STRIPES","WORLD"}:
            skips["ALL_STAR_EXCLUDED"]+=1;continue
        g=id(r["game_id"]);h,a=team(r["home_abbreviation"]),team(r["away_abbreviation"]);d=date(r["game_date"],season)
        if g in games or h==a:raise ValueError("Schedule identity conflict")
        games[g]=(d,h,a)
    if season==2026 and len(games)!=1230:raise ValueError(f"2025-26 regular-season final coverage {len(games)}; diagnostics={dict(skips)}")
    if season==2027 and not 300<=len(games)<=1230:raise ValueError("Current final schedule coverage insufficient "+str(len(games)))
    if len({t for _,h,a in games.values() for t in (h,a)})!=30:raise ValueError("Missing NBA teams")
    rows=[];covered=set()
    req=["game_id","season","season_type","game_date","athlete_id","athlete_display_name","team_abbreviation","opponent_team_abbreviation","minutes","did_not_play",*FIELDS.values()]
    for r in table(box,req,"player box"):
        if r["season"]!=str(season) or r["season_type"]!="2" or r["game_id"] not in games:continue
        g=r["game_id"];d,h,a=games[g];t,o=team(r["team_abbreviation"]),team(r["opponent_team_abbreviation"])
        try:
            if flag(r["did_not_play"]):skips["DID_NOT_PLAY"]+=1;continue
        except ValueError:skips["UNKNOWN_PARTICIPATION"]+=1;continue
        try:pid=id(r["athlete_id"])
        except ValueError:skips["MISSING_PLAYER_ID"]+=1;continue
        key=(g,pid)
        if (t,o) not in ((h,a),(a,h)) or date(r["game_date"],season)!=d:raise ValueError("Player schedule identity conflict")
        if key in seen:raise ValueError("Duplicate player/game row")
        seen.add(key)
        try:
            if r["minutes"] in ("0","0.0","0:00"):skips["ZERO_MINUTES"]+=1;continue
            m=minutes(r["minutes"]);stats={k:count(r[v]) for k,v in FIELDS.items()};name=r["athlete_display_name"].strip()
            if not name or stats["threes"]*3>stats["points"]:raise ValueError("Invalid player or counts")
        except ValueError:skips["MISSING_OR_INVALID_PARTICIPATION_STATS"]+=1;continue
        rows.append({"playerId":pid,"gameId":g,"name":name,"team":t,"opponent":o,"date":d,"completed":True,"minutes":m,**stats});covered.add(g)
    if len(covered)<.98*len(games) or len(rows)<16*len(games) or len({r["team"] for r in rows})!=30:raise ValueError(f"Insufficient player box coverage: season={season}, games={len(games)}, withRows={len(covered)}, rows={len(rows)}, diagnostics={dict(skips)}")
    if skips["MISSING_PLAYER_ID"]+skips["UNKNOWN_PARTICIPATION"]+skips["MISSING_OR_INVALID_PARTICIPATION_STATS"]>.02*len(rows):raise ValueError(f"Too many uncertain player rows: rows={len(rows)}, diagnostics={dict(skips)}")
    return rows,{"season":season,"completedScheduleGames":len(games),"gamesWithRows":len(covered),"rows":len(rows),"teams":30,"withheld":dict(skips),"lastDate":max(r["date"] for r in rows)}

def main():
    p=argparse.ArgumentParser();p.add_argument("--out",required=True,help="Private local archive (never commit or upload)");p.add_argument("--refresh",action="store_true");a=p.parse_args()
    out=pathlib.Path(a.out)
    if out.exists() and not a.refresh: print("NBA_ARCHIVE_REUSED");return
    b,s=assets("box"),assets("schedule")
    allrows=[];coverage=[];manifest={}
    for season in (2026,2027):
        rows,c=normalize(b[season][0],s[season][0],season)
        allrows.extend(rows);coverage.append(c);manifest[str(season)]={"box":b[season][1],"schedule":s[season][1]}
    keys={(r["playerId"],r["gameId"]) for r in allrows}
    if len(keys)!=len(allrows):raise ValueError("Cross-season duplicate")
    result={"schemaVersion":1,"source":"SPORTSDATAVERSE_ESPN_NBA_PRIVATE","attribution":LICENSE,"policy":POLICY,"assets":manifest,"coverage":coverage,"rows":allrows}
    out.parent.mkdir(parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=out.parent)
    try:
        with os.fdopen(fd,"w") as f:json.dump(result,f,separators=(",",":"),ensure_ascii=True,allow_nan=False)
        os.replace(tmp,out)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
    print("NBA_SDV_COLLECTION_PASS",json.dumps(coverage));print(LICENSE);print(POLICY)
if __name__=="__main__":main()
