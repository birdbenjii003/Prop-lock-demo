"""Exact official school-listed participant name/jersey to same-game ESPN roster ID.
Roster flags deliberately ignored (v1 diagnostic proved them unreliable).
SportsDataverse game_rosters_2025.csv.gz, CC BY 4.0, upstream ESPN.
"""
import csv,gzip,hashlib,json,re,runpy,sys,unicodedata
from collections import Counter,defaultdict
from pathlib import Path
BASE=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-participation-v1.py")))
SIZE=23160462
DIGEST="d70dd1620bf76d252cac05b7d611157a4bea98af6facca55c097d1529cd54035"
def canon(s):
    return "".join(c.lower() for c in unicodedata.normalize("NFKD",s or "") if c.isascii() and c.isalnum())
def jersey(s):
    return int(s) if re.fullmatch(r"\d{1,2}",s or "") else None
def match(participants,rows,known,box):
    idx=defaultdict(set);seen=Counter()
    for r in rows:
        k=(r["team_id"],r["athlete_id"]);seen[k]+=1
        j=jersey(r["jersey"])
        if j is None or not re.fullmatch(r"[1-9]\d*",r["athlete_id"]):continue
        for name in {canon(r["full_name"]),canon(r["athlete_display_name"])}-{""}:
            idx[(r["team_id"],name,j)].add(r["athlete_id"])
    matches=[];counts=Counter();unique=set()
    for p in participants:
        counts["listed"]+=1
        name=canon(p["name"]);j=jersey(p["jersey"])
        if not name or j is None:counts["unmappedOrAmbiguous"]+=1;continue
        ids=idx[(p["team"],name,j)]
        if len(ids)!=1:counts["unmappedOrAmbiguous"]+=1;continue
        pid=next(iter(ids));k=(p["team"],pid)
        if seen[k]!=1:counts["unmappedOrAmbiguous"]+=1;continue
        if k in unique:raise ValueError("DUPLICATE_MAPPED_PARTICIPANT")
        unique.add(k);counts["exactRosterIdentity"]+=1
        counts["alsoNormalizedBox"]+=k in box;counts["notInNormalizedBox"]+=k not in box
        counts["newDefensiveStarterIdentity"]+=k not in box and p["role"]=="defense"
        matches.append({"team":p["team"],"playerId":pid,"role":p["role"],"inNormalizedBox":k in box})
    by={(p["team"],p["playerId"]):p["role"] for p in matches}
    for r in known:
        counts["knownRoleWitnesses"]+=1;k=(r["team"],r["playerId"])
        if k not in by:counts["knownUnmatched"]+=1
        elif by[k]!=r["role"]:counts["knownRoleConflict"]+=1
        else:counts["knownExactRoleMatch"]+=1
    return dict(counts),matches
def main():
    scope_path,roster_path,out=sys.argv[1:4];scope=json.loads(Path(scope_path).read_text())
    if len(scope)!=2:raise ValueError("BOUND_SCOPE")
    raw=Path(roster_path).read_bytes()
    if len(raw)!=SIZE or hashlib.sha256(raw).hexdigest()!=DIGEST:raise ValueError("PUBLISHED_DIGEST_CONFLICT")
    selected={s["source"]["gameId"]:s for s in scope};rosters=defaultdict(list)
    with gzip.open(roster_path,"rt",encoding="utf-8-sig",newline="") as stream:
        reader=csv.DictReader(stream)
        req={"game_id","season","team_id","athlete_id","jersey","full_name","athlete_display_name"}
        if not req.issubset(reader.fieldnames or []):raise ValueError("ROSTER_SCHEMA")
        for r in reader:
            if r["game_id"] not in selected:continue
            s=selected[r["game_id"]]["source"]
            if r["season"]!="2025" or r["team_id"] not in s["teams"].values():raise ValueError("ROSTER_GAME_TEAM_SCOPE")
            rosters[r["game_id"]].append({k:r[k] for k in req})
    parsed=BASE["collect"]([s["source"] for s in scope])
    results=[];allmatches=[]
    for p in parsed:
        gid=p["gameId"];s=selected[gid]
        if p.get("error") or not p.get("substitutesComplete") or len(p.get("participants",[]))!=s["priorCounts"]["listed"]:
            results.append({"gameId":gid,"status":"WITHHELD_SOURCE_REPLAY","reason":p.get("error","LIST_CHANGED")});continue
        counts,matches=match(p["participants"],rosters[gid],s["known"],{(r["team"],str(r["playerId"])) for r in s["box"]})
        status="EXACT_IDENTITY_CANDIDATE_ONLY" if counts.get("knownRoleConflict",0)==0 and counts.get("knownExactRoleMatch",0)>0 else "WITHHELD_ROLE_CONFLICT"
        results.append({"gameId":gid,"status":status,"priorCounts":s["priorCounts"],"counts":counts})
        if status=="EXACT_IDENTITY_CANDIDATE_ONLY":allmatches.extend({"gameId":gid,**m} for m in matches)
    report={"contract":"ncaaf-school-roster-identity-probe-v1","sourceAttribution":"SportsDataverse CC BY 4.0, upstream ESPN, plus official school gamebooks","results":results,"schoolRequests":2,"archiveDownloads":1,"cfbdRequests":0,"oddsRequests":0,"verifiedOutcomesAdded":0,"fullParticipationVerified":False,"calibrationVerified":False,"projection_enabled":False,"rosterFlagsUsed":False}
    Path(out).write_text(json.dumps({"report":report,"identityCandidates":allmatches}))
    print("NCAAF_SCHOOL_ROSTER_IDENTITY "+json.dumps(report,separators=(",",":")))
if __name__=="__main__":main()
