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
def collect(scope):
    approved=[]
    for name in ["prop-lock-ncaaf-gamebook-participation-v1.json","prop-lock-ncaaf-new-participant-books-v1.json","prop-lock-ncaaf-new-participant-books-v2.json"]:
        approved+=json.loads((BASE/name).read_text())
    def plain(s):return {k:v for k,v in s.items() if k!="gameId"}
    if not 1<=len(scope)<=148 or len({s["gameId"] for s in scope})!=len(scope) or any(plain(s) not in [plain(a) for a in approved] for s in scope):raise ValueError("MANIFEST_SCOPE")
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
                return parse(p.stdout.decode("utf-8").split("\f"),s)
        except Exception as e:
            return {"gameId":s["gameId"],"error":str(e) if isinstance(e,ValueError) and re.fullmatch(r"[A-Z_]+",str(e)) else type(e).__name__}
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:return list(pool.map(one,scope))
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
