"""Independently read exact full-game school team turnover totals; bounded approved URLs."""
import concurrent.futures,json,re,runpy,subprocess,sys,tempfile,threading,time
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import urlparse
BASE=Path(__file__).parent
P=runpy.run_path(str(BASE/"prop-lock-ncaaf-new-participant-books-v2.py"))
PA= P["P"]
def norm(s):return re.sub(r"[^A-Za-z0-9]","",s).upper()
def parse(pages,s):
    scores=P["score_proof"](pages,s)
    ps=[p for p in pages[:8] if re.search(r"Team Statistics report",p,re.I)]
    if len(ps)!=1 or s["displayDate"] not in ps[0]:raise ValueError("TEAM_STATS_PAGE")
    page=ps[0]
    h=re.findall(r"^\s*FULL GAME\s+(\S+)\s+(\S+)\s*$",page,re.M|re.I)
    if len(h)!=1 or h[0][0]==h[0][1]:raise ValueError("TEAM_STATS_HEADER")
    def values(pattern,n):
        a=re.findall(r"^\s*"+pattern+r"\s+("+n+r")\s+("+n+r")\s*$",page,re.M|re.I)
        if len(a)!=1:raise ValueError("TEAM_STAT_ROW")
        return [list(map(int,v.split("-"))) for v in a[0]]
    f=values(r"Fumbles\s*:\s*Number-Lost",r"\d+-\d+")
    # Yardage may be negative. The signed middle field is parsed separately.
    i=re.findall(r"^\s*Interceptions\s*:\s*Number-Y(?:d|ard)s?-TD\s+(\d+)-(-?\d+)-(\d+)\s+(\d+)-(-?\d+)-(\d+)\s*$",page,re.M|re.I)
    if len(i)!=1:raise ValueError("TEAM_INTERCEPTION_ROW")
    ints=[list(map(int,i[0][:3])),list(map(int,i[0][3:]))]
    if any(a[1]>a[0] for a in f) or any(a[2]>a[0] or a[0]==0 and a[1]!=0 for a in ints):raise ValueError("TEAM_STAT_CONTRADICTION")
    rows=[{"label":norm(h[0][j]),"fumbles":f[j][0],"lost":f[j][1],"interceptions":ints[j][0],"interceptionYards":ints[j][1],"interceptionTDs":ints[j][2]} for j in range(2)]
    return {"gameId":s["gameId"],"date":s["date"],"scores":scores,"columns":rows}
def individual_fumbles(pages,s):
    ps=[p for p in pages[:8] if re.search(r"Individual Statistics report",p,re.I) and s["displayDate"] in p]
    if not ps:raise ValueError("INDIVIDUAL_REPORT_MISSING")
    lines=[l.strip() for l in "\n".join(ps).splitlines()]
    h=[j for j,l in enumerate(lines) if l.upper()=="FUMBLES"]
    if len(h)!=1:raise ValueError("FUMBLES_SECTION_MISSING")
    results={}
    for line in lines[h[0]+1:h[0]+12]:
        if not line:continue
        m=re.fullmatch(r"(.*?)\s+-\s+(.+)",line)
        if not m:continue
        t=PA["team_label"](m[1],s)
        if not t:continue
        if t in results:raise ValueError("DUPLICATE_FUMBLE_TEAM")
        body=m[2].strip()
        if body.casefold()=="none":results[t]=[];continue
        entries=[]
        for chunk in body.split(","):
            m2=re.fullmatch(r"\s*(.+?)\s+(\d+)-(\d+)\s*",chunk)
            if not m2:raise ValueError("FUMBLE_PLAYER_SYNTAX")
            n,l=int(m2[2]),int(m2[3])
            if l>n or n<=0:raise ValueError("FUMBLE_PLAYER_COUNT")
            entries.append({"name":m2[1],"fumbles":n,"lost":l})
        if len({norm(r["name"]) for r in entries})!=len(entries):raise ValueError("FUMBLE_PLAYER_DUPLICATE")
        results[t]=entries
        if len(results)==2:break
    if set(results)!=set(s["teams"].values()):raise ValueError("FUMBLE_TEAM_MISSING")
    return results
def collect(scope):
    approved=json.loads(Path(__file__).with_suffix(".json").read_text())
    def plain(s):return {k:v for k,v in s.items() if k!="gameId"}
    if len(scope)!=9 or len({s["gameId"] for s in scope})!=len(scope) or scope!=approved:raise ValueError("MANIFEST_SCOPE")
    locks={urlparse(s["url"]).netloc:threading.Lock() for s in scope}
    permitted={urlparse(a["url"]).netloc for a in approved}
    def one(s):
        try:
            with locks[urlparse(s["url"]).netloc]:
                with urlopen(Request(s["url"],headers={"User-Agent":"PropLock historical turnover verification/1.0"}),timeout=25) as res:
                    u=urlparse(res.url)
                    known=(urlparse(s["url"]).hostname=="arkansasrazorbacks.com" and (u.hostname or "").endswith(".cloudfront.net"))
                    if res.status!=200 or u.scheme!="https" or u.username or u.password or (u.netloc not in permitted and not known):raise ValueError("SOURCE_REDIRECT")
                    raw=res.read(8*1024*1024+1)
                time.sleep(.25)
            if len(raw)>8*1024*1024 or not raw.startswith(b"%PDF-"):raise ValueError("PDF_INVALID")
            with tempfile.NamedTemporaryFile(suffix=".pdf") as fp:
                fp.write(raw);fp.flush()
                p=subprocess.run(["pdftotext","-layout","-f","1","-l","8",fp.name,"-"],capture_output=True,check=True,timeout=25)
                pages=p.stdout.decode("utf-8").split("\f")
                result=parse(pages,s)
                try:result["fumbleList"]=individual_fumbles(pages,s)
                except ValueError as e:result["fumbleListWithheld"]=str(e)
                return result
        except Exception as e:
            return {"gameId":s["gameId"],"error":str(e) if isinstance(e,ValueError) and re.fullmatch(r"[A-Z_]+",str(e)) else type(e).__name__}
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:return list(pool.map(one,scope))
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
