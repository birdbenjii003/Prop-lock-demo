"""Bounded CC-BY-4.0 SportsDataverse game-roster evidence comparison.
Source: https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_cfb_game_rosters/game_rosters_2025.csv.gz
Published source digest pinned; this is not an outcome or snap-duration feed.
"""
import csv,gzip,hashlib,json,re,sys
from collections import Counter,defaultdict
URL="https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_cfb_game_rosters/game_rosters_2025.csv.gz"
SIZE=23160462
DIGEST="d70dd1620bf76d252cac05b7d611157a4bea98af6facca55c097d1529cd54035"
FIELDS={"game_id","season","athlete_id","team_id","starter","did_not_play","home_away","jersey"}
def boolvalue(x):
    if x.strip().lower()=="true":return True
    if x.strip().lower()=="false":return False
    return None
def audit(rows,scope):
    games={r["gameId"]:r for r in scope["games"]}
    roster={};bad=Counter();duplicate=set();counts=defaultdict(Counter);flags=Counter()
    for r in rows:
        gid=r["game_id"]
        if gid not in games:continue
        g=games[gid];team=r["team_id"];pid=r["athlete_id"]
        if r["season"]!="2025" or team not in (g["home"],g["away"]) or not re.fullmatch(r"[1-9]\d*",pid) or r["home_away"]!=("home" if team==g["home"] else "away"):
            bad["INVALID_GAME_TEAM_PLAYER_SIDE"]+=1;continue
        k=(gid,team,pid)
        if k in roster:duplicate.add(k);continue
        starter=boolvalue(r["starter"]);dnp=boolvalue(r["did_not_play"])
        roster[k]=(starter,dnp)
    for k in duplicate:roster.pop(k,None)
    bad["DUPLICATE_GAME_TEAM_PLAYER"]=len(duplicate)
    for (gid,team,pid),(starter,dnp) in roster.items():
        counts[gid]["roster"]+=1;counts[gid]["played_flag"]+=dnp is False;counts[gid]["dnp_flag"]+=dnp is True;counts[gid]["dnp_unknown"]+=dnp is None;counts[gid]["starter_flag"]+=starter is True;counts[gid]["starter_unknown"]+=starter is None
        flags["starter_true_dnp_true"]+=starter is True and dnp is True
    witnesses={}
    for label,seq in [("positiveBoxAction",scope["box"]),("schoolListed",scope["official"])]:
        c=Counter()
        for x in seq:
            k=(x["gameId"],x["team"],x["playerId"]);c["total"]+=1
            if k not in roster:c["unmatched"]+=1;continue
            c["exactIdentity"]+=1;starter,dnp=roster[k]
            c["explicitPlayed"]+=dnp is False;c["explicitDNPConflict"]+=dnp is True;c["playedFlagUnknown"]+=dnp is None
            if x.get("role") in ("offense","defense"):
                c["schoolStarter"]+=1;c["starterMatch"]+=starter is True;c["starterConflict"]+=starter is False;c["starterUnknown"]+=starter is None
            elif x.get("role")=="substitute":
                c["schoolSubstitute"]+=1;c["substituteFlaggedStarter"]+=starter is True
        witnesses[label]=dict(c)
    comp=Counter()
    for r in scope["reports"]:
        c=counts[r["gameId"]];comp["schoolCompleteGames"]+=1
        if not c["roster"]:comp["rosterMissingGames"]+=1
        else:
            comp["samePlayedHeadcount"]+=c["played_flag"]==r["listed"]
            comp["playedHeadcountExceedsSchool"]+=c["played_flag"]>r["listed"]
            comp["playedHeadcountBelowSchool"]+=c["played_flag"]<r["listed"]
            comp["unknownFlagGames"]+=c["dnp_unknown"]>0
    total=Counter()
    for c in counts.values():total.update(c)
    return {"contract":"ncaaf-public-game-roster-probe-v1","source":URL,"sourceDigest":"sha256:"+DIGEST,"sourceAttribution":"SportsDataverse, cfbfastR-cfb-data, CC BY 4.0; upstream ESPN","retainedGames":len(games),"coveredGames":len(counts),"flagCounts":dict(total),"invalid":dict(bad),"flagConflicts":dict(flags),"witnesses":witnesses,"headcountComparison":dict(comp),"fullParticipationVerified":False,"verifiedOutcomesAdded":0,"calibrationVerified":False,"projection_enabled":False,"cfbdRequests":0,"oddsRequests":0,"directEspnRequests":0,"archiveDownloads":1}
def main():
    file,scope_path,out=sys.argv[1:4]
    with open(file,"rb") as f:
        b=f.read(SIZE+1)
    if len(b)!=SIZE or hashlib.sha256(b).hexdigest()!=DIGEST:raise ValueError("PUBLISHED_ASSET_DIGEST_CONFLICT")
    with open(scope_path) as f:scope=json.load(f)
    with gzip.open(file,"rt",encoding="utf-8-sig",newline="") as f:
        rows=csv.DictReader(f)
        if not FIELDS.issubset(rows.fieldnames or []):raise ValueError("ROSTER_SCHEMA_MISSING")
        report=audit(rows,scope)
    with open(out,"w") as f:json.dump(report,f)
    print("NCAAF_PUBLIC_ROSTER_PROBE "+json.dumps(report,separators=(",",":")))
if __name__=="__main__":main()
