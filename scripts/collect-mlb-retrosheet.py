#!/usr/bin/env python3
"""One season of explicitly reusable Retrosheet data; exact Chadwick ID join."""
import argparse, collections, csv, datetime as dt, hashlib, io, json, os, pathlib, re, tempfile, urllib.request, zipfile

SEASON=2026
RETRO_URL="https://www.retrosheet.org/downloads/2026/2026csvs.zip"
REGISTER_URL="https://codeload.github.com/chadwickbureau/register/zip/refs/heads/master"
NOTICE="The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at 20 Sunset Rd., Newark, DE 19711."
ATTRIBUTION="Player identifiers: Chadwick Baseball Bureau Persons Register, Open Data Commons Attribution License 1.0 (https://github.com/chadwickbureau/register)."
TEAMS=dict(zip("ANA ARI ATL BAL BOS CHA CHN CIN CLE COL DET HOU KCA LAN MIA MIL MIN NYA NYN OAK PHI PIT SDN SEA SFN SLN TBA TEX TOR WAS".split(),[108,109,144,110,111,145,112,113,114,115,116,117,118,119,146,158,142,147,121,133,143,134,135,136,137,138,139,140,141,120]))
TEAMS["ATH"]=133
TEAMS["FLO"]=146
TEAMS["WSN"]=120

def fetch(url,limit=100_000_000):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"PropLock historical research/1.0"}),timeout=60) as r:
        raw=r.read(limit+1)
    if len(raw)>limit: raise ValueError("Download exceeds bound")
    return raw

def member(z, name):
    matches=[i for i in z.infolist() if pathlib.PurePosixPath(i.filename).name.lower() in (name.lower(),str(SEASON)+name.lower())]
    if len(matches)!=1 or matches[0].file_size>70_000_000: raise ValueError("Missing, ambiguous or oversized file "+name)
    return matches[0]

def table(z,name,required):
    with z.open(member(z,name)) as f:
        reader=csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",errors="strict",newline=""))
        if not set(required)<=set(reader.fieldnames or []): raise ValueError(f"Missing columns {name}: {sorted(set(required)-set(reader.fieldnames or []))}; available={reader.fieldnames}")
        yield from reader

def register(raw, wanted):
    pairs=collections.defaultdict(set); reverse=collections.defaultdict(set)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names=[i for i in z.infolist() if re.fullmatch(r"people-[0-9a-f]\.csv",pathlib.PurePosixPath(i.filename).name)]
        if len(names)!=16 or sum(i.file_size for i in names)>250_000_000: raise ValueError("Register structure invalid")
        for info in names:
            with z.open(info) as f:
                rows=csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
                if not {"key_retro","key_mlbam"}<=set(rows.fieldnames or []): raise ValueError("Missing register IDs")
                for r in rows:
                    retro,mlb=r["key_retro"],r["key_mlbam"]
                    if retro and mlb and mlb.isascii() and mlb.isdigit() and 0<int(mlb)<10_000_000:
                        if retro in wanted:pairs[retro].add(int(mlb))
                        reverse[int(mlb)].add(retro)
    return {k:next(iter(v)) for k,v in pairs.items() if len(v)==1 and len(reverse[next(iter(v))])==1}

def integer(x):
    if not isinstance(x,str) or not re.fullmatch(r"[0-9]+",x): raise ValueError("Invalid count")
    n=int(x)
    if n>500: raise ValueError("Count exceeds per-game bound")
    return n

def pitcher_role(seq, gs):
    sequence=integer(seq)
    if sequence<1:raise ValueError("Invalid pitching order")
    # The published p_seq field independently identifies starting order.
    # The optional p_gs flag is only corroboration, never fill it with zero.
    if gs not in (None,""):
        started=integer(gs)
        if started not in (0,1) or (sequence==1)!=(started==1):raise ValueError("Pitching role conflict")
    return "STARTER" if sequence==1 else "RELIEVER"

def date(x):
    return dt.datetime.strptime(x,"%Y%m%d").date().isoformat()

def normalize(raw, regraw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        players={}
        for r in table(z,"allplayers.csv",["id","first","last"]):
            if r.get("season",str(SEASON))!=str(SEASON):continue
            v=(r["first"].strip()+" "+r["last"].strip(),r.get("throw",r.get("throws")) if r.get("throw",r.get("throws")) in ("L","R") else None)
            if r["id"] in players and players[r["id"]]!=v: raise ValueError("Conflicting player metadata")
            players[r["id"]]=v
        mapping=register(regraw,players)
        games={};numeric_ids=set();game_types=collections.Counter()
        for r in table(z,"gameinfo.csv",["gid","visteam","hometeam","date","number","gametype","box","forfeit","suspend","vruns","hruns"]):
            game_types[r["gametype"]]+=1
            if r.get("season",str(SEASON))!=str(SEASON) or r["gametype"]!="regular" or r["box"]!="y" or r["forfeit"] or r["suspend"]:continue
            home,away=TEAMS.get(r["hometeam"]),TEAMS.get(r["visteam"])
            day=date(r["date"]);n=integer(r["number"])
            if not home or not away or home==away or n>3 or str(SEASON)!=day[:4] or integer(r["vruns"])==integer(r["hruns"]):raise ValueError("Invalid regular-season game")
            # Stable internal numeric ID: 8-digit date + 3-digit home team + game number.
            # Not an MLBAM gamePk. Keep the original Retrosheet gid on each row.
            numeric=r["date"]+str(home)+str(n)
            if r["gid"] in games or numeric in numeric_ids:raise ValueError("Duplicate game identity")
            games[r["gid"]] = (day,home,away,numeric);numeric_ids.add(numeric)
        if len(games)<2300 or len(games)>2500 or len({t for _,h,a,_ in games.values() for t in (h,a)})!=30:raise ValueError("Season game coverage insufficient: "+str(len(games))+" "+str(game_types))
        fields_b={"plateAppearances":"b_pa","atBats":"b_ab","hits":"b_h","homeRuns":"b_hr","runs":"b_r","rbi":"b_rbi","walks":"b_w","strikeouts":"b_k","stolenBases":"b_sb"}
        fields_p={"outs":"p_ipouts","battersFaced":"p_bfp","strikeouts":"p_k","hitsAllowed":"p_h","walksAllowed":"p_w","earnedRuns":"p_er"}
        rows=[];withheld=collections.Counter();seen=set();conflicts=set()
        for role,filename,fields in [("BATTER","batting.csv",fields_b),("PITCHER","pitching.csv",fields_p)]:
            extra=["b_d","b_t"] if role=="BATTER" else ["p_seq","p_gs"]
            for r in table(z,filename,["gid","id","team","opp","date","vishome","stattype",*fields.values(),*extra]):
                if r["gid"] not in games:continue
                key=(r["gid"],r["id"],role)
                if r["stattype"]=="official":conflicts.add(key);continue
                if r["stattype"]!="value":continue
                if key in seen:raise ValueError("Duplicate player game row")
                seen.add(key)
                day,home,away,gid=games[r["gid"]]
                team,opp=TEAMS.get(r["team"]),TEAMS.get(r["opp"])
                side="home" if team==home and opp==away else "away" if team==away and opp==home else None
                if not side or r["vishome"]!=("h" if side=="home" else "v") or date(r["date"])!=day:raise ValueError("Player game identity mismatch")
                ident=mapping.get(r["id"]);person=players.get(r["id"])
                if not ident or not person or not person[0].strip():withheld["UNMAPPED_PLAYER"]+=1;continue
                try:
                    stats={k:integer(r[v]) for k,v in fields.items()}
                    if role=="BATTER":
                        doubles,triples=integer(r["b_d"]),integer(r["b_t"])
                        if doubles+triples+stats["homeRuns"]>stats["hits"] or not stats["hits"]<=stats["atBats"]<=stats["plateAppearances"]:raise ValueError("Batting count conflict")
                        stats["totalBases"]=stats["hits"]+doubles+triples*2+stats["homeRuns"]*3
                        if stats["plateAppearances"]==0:withheld["ZERO_OPPORTUNITY"]+=1;continue
                        pitching=None
                    else:
                        if stats["strikeouts"]>stats["battersFaced"]:raise ValueError("Pitching count conflict")
                        if stats["battersFaced"]==0:withheld["ZERO_OPPORTUNITY"]+=1;continue
                        pitching=pitcher_role(r["p_seq"],r["p_gs"])
                except ValueError:withheld["INVALID_STAT_OR_ROLE"]+=1;continue
                rows.append({"sport":"MLB","playerKey":"mlb:"+str(ident),"playerId":ident,"name":person[0],"role":role,"gameId":gid,"retrosheetGameId":r["gid"],"retrosheetPlayerId":r["id"],"date":day,"team":str(team),"opp":str(opp),"venueSide":side,"pitchingRole":pitching,"throwsHand":person[1],"stats":stats})
        rows=[r for r in rows if (r["retrosheetGameId"],r["retrosheetPlayerId"],r["role"]) not in conflicts]
        withheld["OFFICIAL_DISCREPANCY_ROWS"]=len(conflicts)
        counts=collections.Counter(r["role"] for r in rows)
        if counts["BATTER"]<35000 or counts["PITCHER"]<15000 or len({r["team"] for r in rows})!=30:raise ValueError("Insufficient normalized coverage "+str(counts)+" "+str(withheld))
        if len({(r["role"],r["playerId"],r["gameId"]) for r in rows})!=len(rows):raise ValueError("Canonical duplicate")
        return {"schemaVersion":1,"source":"RETROSHEET_2026_CHADWICK_REGISTER","attribution":[NOTICE,ATTRIBUTION],"season":SEASON,"sourceHashes":{"retrosheet":hashlib.sha256(raw).hexdigest(),"register":hashlib.sha256(regraw).hexdigest()},"coverage":{"gameCandidates":len(games),"gamesWithRows":len({r["gameId"] for r in rows}),"teams":30,"rows":len(rows),"roles":dict(counts),"withheld":dict(withheld),"gameIdNamespace":"INTERNAL_RETROSHEET_NUMERIC_NOT_MLBAM","scheduleIndependentlyVerified":False},"rows":rows}

def main():
    p=argparse.ArgumentParser();p.add_argument("--out",default=".mlb-retrosheet/2026.json");a=p.parse_args()
    out=pathlib.Path(a.out)
    if out.exists():raise ValueError("Refuse to overwrite retained archive; use a new path for deliberate refresh")
    result=normalize(fetch(RETRO_URL),fetch(REGISTER_URL))
    out.parent.mkdir(parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=out.parent)
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as f:json.dump(result,f,separators=(",",":"),ensure_ascii=True,allow_nan=False)
        os.replace(tmp,out)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
    print("MLB_RETROSHEET_COLLECTION_PASS",json.dumps(result["coverage"]))
    print(NOTICE);print(ATTRIBUTION)

if __name__=="__main__":main()
