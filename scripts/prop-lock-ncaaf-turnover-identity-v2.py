"""Conservative same-game identity diagnostic; not a grading feed.
SportsDataverse CC BY 4.0, ESPN and official school gamebooks.
"""
import csv,gzip,hashlib,json,re,sys,unicodedata
from pathlib import Path
from collections import defaultdict,Counter
ASSETS={"2024":(24449449,"3decce64be306bca22c5e754382ab6d62a16ee3d5e2b745c8d883c317a4af655"),"2025":(23160462,"d70dd1620bf76d252cac05b7d611157a4bea98af6facca55c097d1529cd54035")}
def norm(s):
    return " ".join(re.findall(r"[a-z0-9]+", "".join(c for c in unicodedata.normalize("NFKD",s.lower()) if not unicodedata.combining(c))))
def index(rows):
    names=defaultdict(set)
    for r in rows:
        if not re.fullmatch(r"[0-9]+",r["athlete_id"]):continue
        for k in ("full_name","athlete_display_name"):
            n=norm(r[k])
            if len(n.split())>=2:names[n].add((r["team_id"],r["athlete_id"]))
    return names
def interception_index(rows):
    aliases=defaultdict(set)
    for r in rows:
        if not re.fullmatch(r"[0-9]+",r["athlete_id"]):continue
        identity=(r["team_id"],r["athlete_id"])
        for field in ("full_name","athlete_display_name"):
            parts=norm(r[field]).split()
            if len(parts)<2:continue
            # Last-name-first form must include a comma in the original play.
            aliases[("reversed", " ".join(parts[1:]+parts[:1]))].add(identity)
            jersey=r.get("jersey","")
            if re.fullmatch(r"[0-9]{1,2}",jersey):
                aliases[("numbered",str(int(jersey))," ".join([parts[0][0],*parts[1:]]))].add(identity)
    return aliases
def match_interception(t,typ,names,eligible,labels,aliases):
    # Explicit role marker is required. In the older ESPN wording the
    # interceptor's full name is directly between "pass intercepted" and "return".
    if re.search(r"\bpass intercepted\s+(?!by\b)",t,re.I):
        m=re.search(r"\bpass intercepted\s+([^,]+?)\s+return\b",t,re.I)
        if m:
            ids=names.get(norm(m[1]),set())
            if len(ids)==1 and next(iter(ids)) in eligible:return next(iter(ids))
        return None
    m=re.search(r"\b(?:intercepted|interception)\s+by\s+",t,re.I)
    if not m:return None
    fragment=t[m.end():]
    numbered=re.match(r"#([0-9]{1,2})\s+([^#]+?)\s+(?:at|return|in the end zone|for)\b",fragment,re.I)
    if numbered:
        ids=aliases.get(("numbered",str(int(numbered[1])),norm(numbered[2])),set())
        if len(ids)==1 and next(iter(ids)) in eligible:return next(iter(ids))
        return None
    reversed_name=re.match(r"([^,]+),\s*([^,]+?)\s+(?:at|return|for)\b",fragment,re.I)
    if reversed_name:
        ids=aliases.get(("reversed",norm(reversed_name[1]+" "+reversed_name[2])),set())
        if len(ids)==1 and next(iter(ids)) in eligible:return next(iter(ids))
        return None
    return match_at(fragment,names,eligible,labels)
def match_at(fragment,names,eligible,labels,tail=False):
    t=norm(fragment);possible=set()
    # Full names only. Shorter matching prefixes cannot disambiguate a longer name.
    for n,ids in names.items():
        variants=[n]
        for team,_ in ids:
            variants.extend(norm(l)+" "+n for l in labels.get(team,[]) if norm(l))
        if any((t==v or (t.endswith(" "+v) if tail else t.startswith(v+" "))) for v in variants):
            possible.update(ids)
    if len(possible)!=1:return None
    found=next(iter(possible))
    return found if found in eligible else None
def actor(text,pattern,names,eligible,labels,tail=False):
    matches=list(re.finditer(pattern,text,re.I))
    if len(matches)!=1:return None
    m=matches[0]
    return match_at(text[:m.start()] if tail else text[m.end():],names,eligible,labels,tail)
def parse(event,names,eligible,labels,aliases=None):
    t=event["text"];typ=event["type"]
    if event["conflict"] or re.search(r"\b(no play|overturned|nullified|reversed|incomplete|penalty|review|lateral)\b",t,re.I):
        return {}, "CONFLICT_OR_COMPLEX_PLAY"
    out={}
    if re.search(r"\bintercept(?:ed|ion|s)\b",t+" "+typ,re.I):
        v=match_interception(t,typ,names,eligible,labels,aliases or {})
        if v:out["interception"]=v
    if re.search(r"\bfumbl(?:e|ed|es)\b",t+" "+typ,re.I):
        # Repeated fumble actions are not adjudicated.
        if len(re.findall(r"\bfumbl(?:e|ed|es)\b",t,re.I))!=1:return out,"MULTIPLE_OR_MISSING_FUMBLE_MARKERS"
        f=actor(t,r"\b(?:fumble|fumbled)\s+by\s+",names,eligible,labels)
        if not f:f=actor(t,r"\s+fumbl(?:ed|es)\b",names,eligible,labels,True)
        rec=actor(t,r"\brecovered\s+by\s+",names,eligible,labels)
        if f:out["fumbler"]=f
        if rec:out["recoverer"]=rec
        if f and rec and f[0]!=rec[0] and "interception" not in out:out["opposing_recovery_pair"]=f
    return out, "ATTRIBUTION_CANDIDATE" if out else "NO_EXACT_WITNESS"
def main():
    scope,root,out=sys.argv[1:4]
    games=json.loads(Path(scope).read_text());selected={g["gameId"]:g for g in games}
    if len(games)!=102 or len(selected)!=102:raise ValueError("SCOPE")
    rosters=defaultdict(list)
    for year,(size,digest) in ASSETS.items():
        p=Path(root)/f"game_rosters_{year}.csv.gz"
        b=p.read_bytes()
        if len(b)!=size or hashlib.sha256(b).hexdigest()!=digest:raise ValueError("PUBLISHED_DIGEST_CONFLICT")
        with gzip.open(p,"rt",encoding="utf-8-sig",newline="") as stream:
            reader=csv.DictReader(stream);req={"game_id","season","team_id","athlete_id","full_name","athlete_display_name","jersey"}
            if not req.issubset(reader.fieldnames or []):raise ValueError("ROSTER_SCHEMA")
            for r in reader:
                g=selected.get(r["game_id"])
                if not g or g["date"][:4]!=year:continue
                if r["season"]!=year or r["team_id"] not in g["teams"]:raise ValueError("ROSTER_GAME_TEAM_SCOPE")
                rosters[r["game_id"]].append(r)
    counts=Counter();candidates=[];statuses=Counter();reconciliation=Counter();boxComparisons=Counter()
    for g in games:
        names=index(rosters[g["gameId"]]);aliases=interception_index(rosters[g["gameId"]]);eligible={(r["team"],str(r["playerId"])):r for r in g["ids"]}
        all_ids={(r["team_id"],r["athlete_id"]) for r in rosters[g["gameId"]]}
        if not eligible.keys()<=all_ids:raise ValueError("RETAINED_ID_MISSING")
        team_counts=Counter();player_counts=Counter()
        for event in g["events"]:
            counts["rareEventPlays"]+=1
            actors,status=parse(event,names,eligible,g["labels"],aliases);statuses[status]+=1
            for role,identity in actors.items():
                counts[role]+=1
                if not eligible[identity]["inNormalizedBox"]:counts[role+"OutsideBox"]+=1
                team_counts[(role,identity[0])]+=1;player_counts[(role,identity)]+=1
                candidates.append({"gameId":g["gameId"],"playId":event["id"],"role":role,"team":identity[0],"playerId":identity[1]})
        for team in g["teams"]:
            opp=next(t for t in g["teams"] if t!=team)
            for role,source,stat in [("interception",opp,"Team interceptions thrown"),("opposing_recovery_pair",team,"Team fumbles lost")]:
                expected=g["teamStats"].get(source,{}).get(stat)
                actual=team_counts[(role,team)]
                state="missing" if type(expected) not in (int,float) or expected<0 or int(expected)!=expected else "match" if actual==expected else "short" if actual<expected else "excess"
                reconciliation[role+"_"+state]+=1
        for b in g["box"]:
            identity=(b["team"],b["playerId"])
            for role,stat in [("interception","Defensive Interceptions"),("fumbler","Fumbles"),("opposing_recovery_pair","Fumbles Lost"),("recoverer","Fumbles Recovered")]:
                if stat not in b["stats"] or b["stats"][stat]<=0:continue
                actual=player_counts[(role,identity)];expected=b["stats"][stat]
                boxComparisons[role+("_match" if actual==expected else "_short" if actual<expected else "_excess")]+=1
    report={"contract":"ncaaf-turnover-identity-v2","games":len(games),"counts":dict(counts),"states":dict(statuses),"teamTotals":dict(reconciliation),"positiveBoxComparisons":dict(boxComparisons),"archiveDownloads":2,"schoolRequests":0,"oddsRequests":0,"cfbdRequests":0,"verifiedOutcomesAdded":0,"missingValuesInferred":False,"projection_enabled":False,"calibrationVerified":False}
    Path(out).write_text(json.dumps({"report":report,"candidates":candidates}))
    print("NCAAF_TURNOVER_IDENTITY "+json.dumps(report,separators=(",",":")))
if __name__=="__main__":main()
