"""Audit exactly the pinned NHL missing goalie-team slots against official event records.
No inference, no source overwrite, and no promotion of a disputed outcome."""
import hashlib, json, pathlib, runpy, sys, urllib.request, time
from collections import Counter
P=pathlib.Path
base=runpy.run_path(str(P(__file__).with_name("nhl-trait-history-depth.py")))["b"]
manifest=json.loads(P("data/nhl/current-history-20261227-manifest.json").read_text())
def read_pinned(p):
    raw=p.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=manifest["normalizedSha256"]:raise ValueError("ARCHIVE_DIGEST")
    return json.loads(raw)
def source_rows(report,old,root):
    a=next(x for x in report["assets"] if x["name"].startswith("goalie_box_"))
    for d in (old,root):
        f=d/a["name"]
        if f.is_file() and hashlib.sha256(f.read_bytes()).hexdigest()==a["sha256"]:
            return base["load"](f,{"size":a["size"],"digest":"sha256:"+a["sha256"]})
    raise ValueError("PINNED_RAW_GOALIE_SOURCE_UNAVAILABLE")
def audit_event(gid, team, player, box, event, reference):
    if str(event.get("id"))!=gid or event.get("gameDate")!=reference["date"] or event.get("gameType")!=2 or event.get("gameState") not in ("OFF","FINAL"):raise ValueError("EVENT_GAME_IDENTITY")
    sides={str(event.get(s+"Team",{}).get("id")) for s in ("home","away")}
    if sides!={team,reference["team"]}:raise ValueError("EVENT_TEAM_IDENTITY")
    plays=event.get("plays")
    if not isinstance(plays,list) or not plays or len({p.get("eventId") for p in plays})!=len(plays):raise ValueError("EVENT_SCHEMA_OR_DUPLICATE")
    target=int(player); counts=Counter(); goals=[]; other=Counter()
    for p in plays:
        kind=p.get("typeDescKey");period=p.get("periodDescriptor",{}).get("periodType")
        if period=="SO" or kind not in ("shot-on-goal","goal"):continue
        d=p.get("details") or {}
        if str(d.get("eventOwnerTeamId"))!=reference["team"]:continue
        goalie=d.get("goalieInNetId")
        if goalie!=target:
            other[kind+("_NO_GOALIE" if not goalie else "_OTHER_GOALIE")]+=1
            continue
        counts[kind]+=1
        if kind=="goal":
            goals.append({"eventId":p["eventId"],"period":p.get("periodDescriptor",{}).get("number"),"shotType":d.get("shotType"),"detailKeys":sorted(d.keys()),"goalieInNetId":goalie})
    roster=[r for r in event.get("rosterSpots",[]) if r.get("playerId")==target and str(r.get("teamId"))==team]
    if len(roster)!=1:raise ValueError("EVENT_PLAYER_ROSTER_IDENTITY")
    side=box["home_away"]
    if side not in ("home","away") or str(event.get(side+"Team",{}).get("id"))!=team:raise ValueError("EVENT_PLAYER_SIDE")
    if box["starter"].lower()!="true" or not 0<base["parse_toi"](box["toi"])<=3900 or not box["player_name"].strip():raise ValueError("RAW_ROLE_IDENTITY")
    raw={k:base["integer"](box[k]) for k in ("saves","shots_against","goals_against")}
    s,g=counts["shot-on-goal"],counts["goal"]
    match={"saves":s==raw["saves"],"goalsAgainst":g==raw["goals_against"],"shotsIncludingGoals":s+g==raw["shots_against"]}
    untyped=[x for x in goals if x["shotType"] is None]
    nonshot=match["saves"] and match["goalsAgainst"] and len(untyped)==1 and s+g==raw["shots_against"]+1 and raw["shots_against"]>=s
    status="EVENT_NON_SHOT_GOAL_EXPLAINED" if nonshot else "EVENT_TRIO_RECONCILED" if all(match.values()) else "EVENT_SOURCE_CONFLICT"
    return {"gameId":gid,"team":team,"playerId":player,"date":reference["date"],"name":box["player_name"],"opp":reference["team"],"venueSide":side,"starter":box["starter"],"toi":box["toi"],"raw":raw,"eventSaves":s,"eventGoals":g,"eventShotsIncludingGoals":s+g,"otherEvents":dict(other),"goalDetails":goals,"matches":match,"status":status}
def run(archive,old,root,out):
    q=read_pinned(archive);out.mkdir(parents=True,exist_ok=True);rows=q["rows"];results=[];requests=0
    for report in q["reports"]:
        raw=source_rows(report,old,root)
        for gap in report["roleGaps"]:
            gid,team=gap["gameId"],gap["team"]
            refs=[r for r in rows if r["gameId"]==gid and r["team"]!=team and r["role"]=="SKATER"]
            if not refs or len({(r["team"],r["date"]) for r in refs})!=1:raise ValueError("PINNED_GAME_IDENTITY")
            if len(gap["withheld"])!=1:raise ValueError("UNEXPECTED_MULTIPLE_GOALIES")
            pid=gap["withheld"][0]["playerId"]
            matching=[r for r in raw if r["game_id"]==gid and r["team_id"]==team and r["player_id"]==pid]
            if len(matching)!=1:raise ValueError("RAW_IDENTITY")
            path=out/(gid+".json")
            try:
                if not path.exists():
                    requests+=1
                    if requests>32:raise ValueError("REQUEST_BUDGET")
                    req=urllib.request.Request("https://api-web.nhle.com/v1/gamecenter/"+gid+"/play-by-play",headers={"User-Agent":"PropLock research/1.0","Accept":"application/json"})
                    with urllib.request.urlopen(req,timeout=20) as resp:
                        payload=resp.read(4_000_001)
                    if len(payload)>4_000_000:raise ValueError("RESPONSE_LIMIT")
                    event=json.loads(payload)
                    result=audit_event(gid,team,pid,matching[0],event,refs[0])
                    path.write_bytes(payload)
                    time.sleep(.15)
                else:result=audit_event(gid,team,pid,matching[0],json.loads(path.read_bytes()),refs[0])
                result["eventSha256"]=hashlib.sha256(path.read_bytes()).hexdigest()
            except Exception as exc:
                result={"gameId":gid,"team":team,"playerId":pid,"date":refs[0]["date"],"status":"SOURCE_UNAVAILABLE","reason":str(exc)[:160]}
            results.append(result)
    if len(results)!=32:raise ValueError("EXPECTED_32_PINNED_GAPS")
    counts=Counter(r["status"] for r in results)
    # Only the two unexplained cases get a second official source request.
    for r in results:
        if r["status"]!="EVENT_SOURCE_CONFLICT":continue
        try:
            gid=r["gameId"];p=out/(gid+"-box.json")
            if not p.exists():
                req=urllib.request.Request("https://api-web.nhle.com/v1/gamecenter/"+gid+"/boxscore",headers={"User-Agent":"PropLock research/1.0","Accept":"application/json"})
                with urllib.request.urlopen(req,timeout=20) as resp: raw=resp.read(2_000_001)
                if len(raw)>2_000_000:raise ValueError("BOX_LIMIT")
                p.write_bytes(raw)
            x=json.loads(p.read_bytes())
            side=r["venueSide"]
            if str(x.get("id"))!=gid or x.get("gameDate")!=r["date"] or str(x.get(side+"Team",{}).get("id"))!=r["team"] or x.get("gameState") not in ("OFF","FINAL"):raise ValueError("BOX_IDENTITY")
            candidates=[g for g in x["playerByGameStats"][side+"Team"]["goalies"] if str(g.get("playerId"))==r["playerId"]]
            if len(candidates)!=1:raise ValueError("BOX_PLAYER")
            g=candidates[0]
            r["currentOfficialBox"]={k:g.get(k) for k in ("saveShotsAgainst","goalsAgainst","toi","starter","saves","shotsAgainst")}
            r["boxSha256"]=hashlib.sha256(p.read_bytes()).hexdigest()
        except Exception as e:r["officialBoxReason"]=str(e)[:160]
    pin=P("data/nhl/goalie-gap-event-recovery-v1.json")
    if pin.exists():
        expected=json.loads(pin.read_text())["entries"]
        actual=[]
        for r in results:
            box=r.get("currentOfficialBox");raw=r["raw"]
            stats={"saves":raw["saves"],"shotsAgainst":raw["shots_against"],"goalsAgainst":raw["goals_against"]}
            if box:
                if box["starter"] is not True or box["toi"]!=r["toi"]:raise ValueError("PIN_CURRENT_BOX_ROLE")
                stats={k:box[k] for k in ("saves","shotsAgainst","goalsAgainst")}
                if box["saveShotsAgainst"]!=str(stats["saves"])+"/"+str(stats["shotsAgainst"]):raise ValueError("PIN_CURRENT_BOX_COUNTS")
            goals=[g for g in r["goalDetails"] if g["shotType"] is None]
            if stats["saves"]!=r["eventSaves"] or stats["goalsAgainst"]!=r["eventGoals"] or len(goals)!=stats["saves"]+stats["goalsAgainst"]-stats["shotsAgainst"] or len(goals)>1:raise ValueError("PIN_EVENT_RECONCILIATION")
            actual.append({"gameId":r["gameId"],"playerId":int(r["playerId"]),"team":r["team"],"opp":r["opp"],"date":r["date"],"name":r["name"],"venueSide":r["venueSide"],"seconds":base["parse_toi"](r["toi"]),"goalieRole":"STARTER","stats":stats,"originalStats":{"saves":raw["saves"],"shotsAgainst":raw["shots_against"],"goalsAgainst":raw["goals_against"]},"eventSaves":r["eventSaves"],"eventGoals":r["eventGoals"],"nonShotGoalEventId":goals[0]["eventId"] if goals else None,"eventSha256":r["eventSha256"],"boxSha256":r.get("boxSha256"),"disposition":"UPDATED_OFFICIAL_BOX_AND_EVENTS" if box else "RETAINED_BOX_AND_EVENTS_EXPLAIN_NON_SHOT_GOAL"})
        if actual!=expected:raise ValueError("RECOVERY_PIN_MISMATCH")
        print("NHL_GOALIE_RECOVERY_PIN_VERIFIED",len(actual))
    result={"status":"ALL_TARGETS_AUDITED","counts":dict(counts),"requests":requests,"officialBoxChecks":sum("currentOfficialBox" in r for r in results),"paidRequests":0,"promoted":0,"results":results}
    (out/"report.json").write_text(json.dumps(result,separators=(",",":")))
    print("NHL_GOALIE_GAP_EVENT_AUDIT",json.dumps(result,separators=(",",":")))
    if counts["SOURCE_UNAVAILABLE"]:raise ValueError("EVENT_SOURCE_UNAVAILABLE")
if __name__=="__main__":run(*(P(x) for x in sys.argv[1:5]))
