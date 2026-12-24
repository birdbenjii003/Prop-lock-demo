"""Expand exact roster crosswalk to all 102 previously parsed complete school lists.
No DNP/starter roster flags or stat outcomes used. Preserve two-game proof.
SportsDataverse CC BY 4.0; upstream ESPN, official school gamebooks.
"""
import csv,gzip,hashlib,json,runpy,sys
from pathlib import Path
from collections import defaultdict,Counter
BASE=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-school-roster-identity-probe-v1.py")))
ASSETS={"2024":{"size":24449449,"digest":"3decce64be306bca22c5e754382ab6d62a16ee3d5e2b745c8d883c317a4af655"},"2025":{"size":23160462,"digest":"d70dd1620bf76d252cac05b7d611157a4bea98af6facca55c097d1529cd54035"}}
def main():
    scope_path,root,prior_path,out=sys.argv[1:5]
    scope=json.loads(Path(scope_path).read_text());prior=json.loads(Path(prior_path).read_text())
    if len(scope)!=100 or len(prior["report"]["results"])!=2 or len(prior["identityCandidates"])!=272:raise ValueError("SCOPE")
    selected={s["source"]["gameId"]:s for s in scope}
    if len(selected)!=100 or any(x["gameId"] in selected for x in prior["report"]["results"]):raise ValueError("OVERLAP")
    rosters=defaultdict(list)
    for year,a in ASSETS.items():
        p=Path(root)/f"game_rosters_{year}.csv.gz";raw=p.read_bytes()
        if len(raw)!=a["size"] or hashlib.sha256(raw).hexdigest()!=a["digest"]:raise ValueError("PUBLISHED_DIGEST_CONFLICT")
        with gzip.open(p,"rt",encoding="utf-8-sig",newline="") as stream:
            reader=csv.DictReader(stream)
            req={"game_id","season","team_id","athlete_id","jersey","full_name","athlete_display_name"}
            if not req.issubset(reader.fieldnames or []):raise ValueError("ROSTER_SCHEMA")
            for r in reader:
                if r["game_id"] not in selected:continue
                s=selected[r["game_id"]]["source"]
                if s["date"][:4]!=year:continue
                if r["season"]!=year or r["team_id"] not in s["teams"].values():raise ValueError("ROSTER_GAME_TEAM_SCOPE")
                rosters[r["game_id"]].append({k:r[k] for k in req})
    results=list(prior["report"]["results"]);allmatches=list(prior["identityCandidates"])
    sources=[s["source"] for s in scope]
    for i in range(0,len(sources),24):
        parsed=BASE["BASE"]["collect"](sources[i:i+24])
        for p in parsed:
            gid=p["gameId"];s=selected[gid]
            if p.get("error") or not p.get("substitutesComplete") or len(p.get("participants",[]))!=s["priorCounts"]["listed"]:
                results.append({"gameId":gid,"status":"WITHHELD_SOURCE_REPLAY","reason":p.get("error","LIST_CHANGED")});continue
            try:
                counts,matches=BASE["match"](p["participants"],rosters[gid],s["known"],{(r["team"],str(r["playerId"])) for r in s["box"]})
            except ValueError as e:
                results.append({"gameId":gid,"status":"WITHHELD_IDENTITY_CONFLICT","reason":str(e)});continue
            status="EXACT_IDENTITY_CANDIDATE_ONLY" if counts.get("knownRoleConflict",0)==0 and counts.get("knownExactRoleMatch",0)>0 else "WITHHELD_ROLE_CONFLICT"
            results.append({"gameId":gid,"status":status,"priorCounts":s["priorCounts"],"counts":counts})
            if status=="EXACT_IDENTITY_CANDIDATE_ONLY":allmatches.extend({"gameId":gid,**m} for m in matches)
        print("NCAAF_ROSTER_IDENTITY_BATCH "+str(min(i+24,len(sources))),flush=True)
    if len(results)!=102 or len(set(r["gameId"] for r in results))!=102 or len(set((r["gameId"],r["team"],r["playerId"]) for r in allmatches))!=len(allmatches):raise ValueError("RESULT_SCOPE")
    good=[r for r in results if r["status"]=="EXACT_IDENTITY_CANDIDATE_ONLY"]
    totals=Counter()
    for r in good:totals.update(r["counts"])
    report={"contract":"ncaaf-school-roster-identity-probe-v2","sourceAttribution":"SportsDataverse CC BY 4.0, upstream ESPN, plus official school gamebooks","reports":len(results),"matchedReports":len(good),"completeExactIdentityLists":sum(r["counts"]["exactRosterIdentity"]==r["counts"]["listed"] and r["counts"].get("knownUnmatched",0)==0 for r in good),"totals":dict(totals),"failures":[r for r in results if r["status"]!="EXACT_IDENTITY_CANDIDATE_ONLY"],"newSchoolRequests":100,"archiveDownloads":2,"cfbdRequests":0,"oddsRequests":0,"verifiedOutcomesAdded":0,"fullParticipationVerified":False,"calibrationVerified":False,"projection_enabled":False,"rosterFlagsUsed":False}
    Path(out).write_text(json.dumps({"report":report,"results":results,"identityCandidates":allmatches}))
    print("NCAAF_SCHOOL_ROSTER_IDENTITY_EXPANDED "+json.dumps(report,separators=(",",":")))
if __name__=="__main__":main()
