"""Official gamebook participation audit: explicit starter and substitute lists only."""
import concurrent.futures, json, re, subprocess, sys, tempfile, time, threading
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlparse
MANIFEST=Path(__file__).with_name("prop-lock-ncaaf-gamebook-participation-v1.json")
MAX_BOOKS=12
ALIASES={"236":("Chattanooga","UT-Chattanooga"),"2309":("Kent State","Kent St."),"2193":("ETSU","East Tennessee State","East Tenn. St."),"166":("New Mexico State","New Mexico St."),"2197":("Eastern Illinois","Eastern Ill."),"2287":("Illinois State","Illinois St."),"2545":("Southeastern Louisiana","Southeastern La."),"113":("Massachusetts","UMass"),"344":("Mississippi St.","Mississippi State","Mississippi St"),"2572":("Southern Miss.","Southern Miss"),"93":("Murray St.","Murray State"),"2050":("Ball St.","Ball State"),"2433":("ULM","Louisiana Monroe","Louisiana-Monroe"),"2377":("McNeese","McNeese State"),"145":("Ole Miss","Mississippi"),"2390":("Miami","Miami (Fla.)","Miami (FL)"),"58":("South Florida","South Fla","South Fla."),"98":("Western Ky.","Western Kentucky"),"2633":("Tennessee",),"61":("Georgia",)}
def norm(s):return " ".join(s.split()).casefold()
def team_label(s,sample):
    s=re.sub(r"^#\d+(?:/#\d+)?\s+","",s.strip())
    hits=[t for label,t in sample["teams"].items() if norm(s) in {norm(label),*(norm(x) for x in ALIASES.get(t,()))}]
    return hits[0] if len(hits)==1 else None
def score_proof(pages,sample):
    hits=[p for p in pages[:2] if re.search(r"score\s+by\s+quarters",p,re.I)]
    if len(hits)!=1 or sample["displayDate"] not in hits[0]:raise ValueError("SCORE_PAGE_IDENTITY")
    expected={sample["teams"][n]:v for n,v in sample["scores"].items()}
    found={}
    for line in hits[0].splitlines():
        m=re.fullmatch(r"\s*(.*?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*",line)
        if not m:continue
        team=team_label(m[1],sample)
        if not team:continue
        values=list(map(int,m.groups()[1:]))
        if team in found or sum(values[:4])!=values[4]:raise ValueError("SCORE_CONFLICT")
        found[team]=values[4]
    if found!=expected:raise ValueError("SCORE_CONFLICT")
    return expected
HEAD=re.compile(r"^\s*Pos\s+##\s+(OFFENSE|DEFENSE)\s*$",re.I)
START=re.compile(r"^\s*([A-Z0-9/-]{1,6})\s+(\d{1,2})\s+([^,]+),\s*([^,]+?)\s*$",re.I)
SUB=re.compile(r"(?:^|,\s*)(\d{1,2})-\s*([^,]+),\s*([^,]+?)(?=,\s*\d{1,2}-|$)")
def parse_starters(lines,sample):
    hs=[(i,m[1].lower()) for i,l in enumerate(lines) if (m:=HEAD.fullmatch(l))]
    if len(hs)!=4 or sorted(r for _,r in hs)!=["defense","defense","offense","offense"]:raise ValueError("STARTER_HEADERS")
    offense_teams=[]
    for i,r in hs:
        if r!="offense":continue
        labels=[team_label(l,sample) for l in lines[max(0,i-3):i] if team_label(l,sample)]
        if len(labels)!=1:raise ValueError("STARTER_TEAM")
        offense_teams.append(labels[0])
    if set(offense_teams)!=set(sample["teams"].values()):raise ValueError("STARTER_TEAM")
    out=[];n={"offense":0,"defense":0}
    for k,(i,role) in enumerate(hs):
        team=offense_teams[n[role]];n[role]+=1
        end=hs[k+1][0] if k+1<len(hs) else len(lines)
        rs=[]
        for line in lines[i+1:end]:
            m=START.fullmatch(line)
            if m:
                rs.append({"team":team,"jersey":m[2],"name":m[4].strip()+" "+m[3].strip(),"role":role})
        if len(rs)!=11:raise ValueError("STARTER_COUNT")
        out+=rs
    return out,hs[0][0]
def parse_substitutes(lines,sample,until):
    labels=[(i,team_label(l,sample)) for i,l in enumerate(lines[:until]) if team_label(l,sample)]
    by={}
    for k,(i,team) in enumerate(labels):
        end=labels[k+1][0] if k+1<len(labels) else until
        text=" ".join(" ".join(lines[i+1:end]).split())
        if not re.match(r"^\d{1,2}-",text):continue
        if team in by:raise ValueError("SUBSTITUTE_SECTION_DUPLICATE")
        rows=[];cursor=0
        for m in SUB.finditer(text):
            if m.start()!=cursor:raise ValueError("SUBSTITUTE_SYNTAX")
            if not m[2].strip() or not m[3].strip():raise ValueError("SUBSTITUTE_NAME")
            rows.append({"team":team,"jersey":m[1],"name":m[3].strip()+" "+m[2].strip(),"role":"substitute"})
            cursor=m.end()
        if not rows or cursor!=len(text):raise ValueError("SUBSTITUTE_SYNTAX")
        by[team]=rows
    if set(by)!=set(sample["teams"].values()):raise ValueError("SUBSTITUTE_SECTIONS")
    return [r for rows in by.values() for r in rows]
def parse_participation(pages,sample):
    ps=[p for p in pages if re.search(r"\bParticipation report\b",p,re.I) and sample["displayDate"] in p]
    if len(ps)!=1:raise ValueError("PARTICIPATION_PAGE")
    lines=[l.strip() for l in ps[0].splitlines() if l.strip()]
    starters,until=parse_starters(lines,sample)
    try:
        subs=parse_substitutes(lines,sample,until)
        complete=True;reason=None
    except ValueError as e:
        subs=[];complete=False;reason=str(e)
    allrows=starters+subs
    keys=[(r["team"],norm(r["name"])) for r in allrows]
    if len(set(keys))!=len(keys):raise ValueError("PARTICIPATION_DUPLICATE")
    return {"participants":allrows,"substitutesComplete":complete,"substituteWithheldReason":reason}
def parse_layout_participation(pages,raw_pages,sample):
    ps=[p for p in pages if re.search(r"\bParticipation report\b",p,re.I) and sample["displayDate"] in p]
    if len(ps)!=1:raise ValueError("PARTICIPATION_PAGE")
    lines=ps[0].splitlines()
    h=re.compile(r"Pos\s+##\s+(OFFENSE|DEFENSE)",re.I)
    hs=[(i,list(h.finditer(l))) for i,l in enumerate(lines) if len(list(h.finditer(l)))==2]
    if len(hs)!=2 or [m[0][1].lower() for _,m in hs]!=["offense","defense"] or any(m[0][1].lower()!=m[1][1].lower() for _,m in hs):raise ValueError("LAYOUT_STARTER_HEADERS")
    i,ms=hs[0];cut=ms[1].start()
    teams=None
    for line in reversed(lines[max(0,i-8):i]):
        pieces=re.split(r"\s{2,}",line.strip())
        found=[team_label(x,sample) for x in pieces if team_label(x,sample)]
        if len(found)==2 and len(set(found))==2:
            teams=found;break
        left,right=team_label(line[:cut],sample),team_label(line[cut:],sample)
        if left and right and left!=right:teams=[left,right];break
    if teams is None:raise ValueError("LAYOUT_STARTER_TEAM")
    starters=[]
    for k,(i,ms) in enumerate(hs):
        cut=ms[1].start();role=ms[0][1].lower();end=hs[k+1][0] if k+1<len(hs) else len(lines)
        counts=[0,0]
        for line in lines[i+1:end]:
            # Position+jersey identifies the column without cutting a name at
            # the header's offset. Use the original offset only if necessary.
            pieces=re.split(r"\s{2,}(?=[A-Z0-9/-]{1,6}\s+\d{1,2}\s+)",line.strip(),maxsplit=1,flags=re.I)
            parts=pieces if len(pieces)==2 and all(START.fullmatch(z) for z in pieces) else (line[:cut],line[cut:])
            for col,part in enumerate(parts):
                m=START.fullmatch(part)
                if m:
                    starters.append({"team":teams[col],"jersey":m[2],"name":m[4].strip()+" "+m[3].strip(),"role":role});counts[col]+=1
        if counts!=[11,11]:raise ValueError("LAYOUT_STARTER_COUNT")
    subs=[];complete=False;reason="SUBSTITUTE_LAYOUT_UNVERIFIED"
    raw=[p for p in raw_pages if re.search(r"\bParticipation report\b",p,re.I) and sample["displayDate"] in p]
    if len(raw)==1:
        rl=[l.strip() for l in raw[0].splitlines() if l.strip()]
        first=next((i for i,l in enumerate(rl) if re.search(r"Pos\s+##\s+OFFENSE",l,re.I)),None)
        if first is not None:
            try:subs=parse_substitutes(rl,sample,first);complete=True;reason=None
            except ValueError as e:reason=str(e)
    allrows=starters+subs;keys=[(r["team"],norm(r["name"])) for r in allrows]
    if len(set(keys))!=len(keys):raise ValueError("PARTICIPATION_DUPLICATE")
    return {"participants":allrows,"substitutesComplete":complete,"substituteWithheldReason":reason}
def allowed_manifest(eligible):
    approved=json.loads(MANIFEST.read_text())
    originals=[{k:v for k,v in s.items() if k!="gameId"} for s in approved]
    return len(eligible)<=MAX_BOOKS and len({x["gameId"] for x in eligible})==len(eligible) and all({k:v for k,v in x.items() if k!="gameId"} in originals for x in eligible)
def collect(eligible):
    if not allowed_manifest(eligible):raise ValueError("UNAPPROVED_REQUEST_SCOPE")
    locks={urlparse(x["url"]).netloc:threading.Lock() for x in eligible}
    permitted={urlparse(x["url"]).netloc for x in json.loads(MANIFEST.read_text())}
    def one(s):
        try:
            with locks[urlparse(s["url"]).netloc]:
                with urlopen(Request(s["url"],headers={"User-Agent":"PropLock historical participation audit/1.0"}),timeout=25) as res:
                    p=urlparse(res.url)
                    known_arkansas=s["gameId"]=="401628373" and s["url"]=="https://arkansasrazorbacks.com/stats/football/2024/05TAMU.pdf" and (p.hostname or "").endswith(".cloudfront.net")
                    if res.status!=200 or p.scheme!="https" or p.username or p.password or (p.netloc not in permitted and not known_arkansas):raise ValueError("SOURCE_REDIRECT")
                    raw=res.read(8*1024*1024+1)
                time.sleep(.25)
            if len(raw)>8*1024*1024 or not raw.startswith(b"%PDF-"):raise ValueError("PDF_INVALID")
            with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
                f.write(raw);f.flush()
                def render(mode):
                    return subprocess.run(["pdftotext",mode,"-f","1","-l","8",f.name,"-"],capture_output=True,check=True,timeout=20).stdout.decode("utf-8").split("\f")
                layout=render("-layout")
                scores=score_proof(layout,s)
                raw_pages=render("-raw")
                try:proof=parse_participation(raw_pages,s)
                except ValueError as first:
                    try:proof=parse_layout_participation(layout,raw_pages,s)
                    except ValueError as second:raise ValueError("RAW_"+str(first)+"__"+str(second)) from None
            return {"gameId":s["gameId"],"date":s["date"],"scores":scores,**proof}
        except Exception as e:
            reason=str(e) if isinstance(e,ValueError) and re.fullmatch("[A-Z_]+",str(e)) else type(e).__name__
            return {"gameId":s["gameId"],"error":reason}
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(one,eligible))
if __name__=="__main__":
    json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
