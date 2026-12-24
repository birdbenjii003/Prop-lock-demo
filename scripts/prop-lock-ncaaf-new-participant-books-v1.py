"""One bounded school PDF download per approved game; validate actual overtime columns."""
import json,re,runpy,sys,subprocess,tempfile,time
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import urlparse
P=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-participation-v2.py")))
B=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-turnovers.py")))
aliases={"23":("San Jose St.","San Jose State","San José State","San José St."),"344":("Mississippi St.","Mississippi State"),"2635":("Tennessee Tech","Tennessee Tech University"),"145":("Ole Miss","Mississippi"),"2638":("UTEP","Texas-El Paso"),"251":("Texas",),"194":("Ohio State",)}
P["team_label"].__globals__["ALIASES"].update(aliases)
def score_proof(pages,s):
    found=[p for p in pages[:2] if re.search(r"score\s+by\s+quarters",p,re.I)]
    if len(found)!=1 or s["displayDate"] not in found[0]:raise ValueError("SCORE_PAGE_IDENTITY")
    expected={s["teams"][n]:v for n,v in s["scores"].items()};scores={};widths=set()
    for line in found[0].splitlines():
        m=re.fullmatch(r"\s*(.*?)\s+((?:\d+\s+){4,16}\d+)\s*",line)
        if not m:continue
        team=P["team_label"](m[1],s)
        if not team:continue
        nums=list(map(int,m[2].split()))
        if team in scores or sum(nums[:-1])!=nums[-1]:raise ValueError("SCORE_CONFLICT")
        scores[team]=nums[-1];widths.add(len(nums))
    if scores!=expected or len(widths)!=1:raise ValueError("SCORE_CONFLICT")
    return scores
def defense(pages,s,scores):
    chosen=[]
    for page in pages[:8]:
        if re.search(r"Defensive Statistics report",page,re.I):
            if s["displayDate"] not in page:raise ValueError("DEFENSE_DATE")
            chosen.append(page)
        elif chosen:break
    if not chosen or not any(re.search(r"FULL GAME",p,re.I) for p in chosen):raise ValueError("DEFENSE_PAGE")
    rows=[];totals={};unassigned={};header=False;team=None;seen=set()
    for line in "\n".join(chosen).splitlines():
        line=line.strip();words=line.split()
        if not words or re.search(r"Defensive Statistics report",line,re.I) or s["displayDate"] in line or re.match(r"^(Date:|Site:|Stadium:|Attendance:|FULL GAME$|POWERED BY genius sports)",line,re.I):continue
        label=P["team_label"](line,s)
        if label:team=label;header=False;continue
        if team and re.fullmatch(r"#\s+Name\s+Solo\s+Ast\s+Total\s+Sacks-Yds\s+TFL-Yds\s+FF\s+FR-Yds\s+Int-Yds\s+BrUp\s+Blks\s+QBH",line,re.I):
            if header:raise ValueError("DUPLICATE_DEFENSE_HEADER")
            header=True;continue
        if not header:continue
        if words[0].casefold().rstrip(":")=="totals":
            if team in totals:raise ValueError("DUPLICATE_DEFENSE_TOTAL")
            totals[team]=B["stat_tail"](words[-11:]);header=False;continue
        if words[0].casefold()=="team" or len(words)>1 and words[1].casefold()=="team" and not words[0].isdigit():
            vals=B["stat_tail"](words[-11:]);unassigned[team]={k:unassigned.get(team,{}).get(k,0)+v for k,v in vals.items()};continue
        if len(words)<13 or not re.fullmatch(r"\d{1,2}",words[0]):raise ValueError("UNEXPECTED_DEFENSIVE_ROW")
        name=" ".join(words[1:-11]);k=(team,name.casefold())
        if not name or k in seen:raise ValueError("DUPLICATE_OR_MISSING_NAME")
        seen.add(k);rows.append({"team":team,"name":name,"jersey":words[0],"stats":B["stat_tail"](words[-11:])})
    if set(totals)!=set(scores):raise ValueError("DEFENSIVE_TEAM_TOTALS_MISSING")
    for team,total in totals.items():
        rs=[r for r in rows if r["team"]==team]
        if not rs or any(sum(r["stats"][k] for r in rs)+unassigned.get(team,{}).get(k,0)!=v for k,v in total.items()):raise ValueError("DEFENSIVE_TOTAL_RECONCILIATION")
    return {"date":s["date"],"scores":scores,"rows":rows,"totals":totals,"unassigned":unassigned}
def collect(manifest):
    allowed=json.loads(Path(__file__).with_suffix(".json").read_text())
    if manifest!=allowed or len(manifest)!=16 or len({s["gameId"] for s in manifest})!=16:raise ValueError("MANIFEST_SCOPE")
    out=[]
    for s in manifest:
        try:
            original=urlparse(s["url"])
            with urlopen(Request(s["url"],headers={"User-Agent":"PropLock historical research audit/1.0"}),timeout=25) as res:
                u=urlparse(res.url)
                # Only identical host or the already observed Arkansas CDN.
                if res.status!=200 or u.scheme!="https" or u.username or u.password or (u.hostname!=original.hostname and not(original.hostname=="arkansasrazorbacks.com" and (u.hostname or "").endswith(".cloudfront.net"))):raise ValueError("SOURCE_REDIRECT")
                raw=res.read(8*1024*1024+1)
            if len(raw)>8*1024*1024 or not raw.startswith(b"%PDF-"):raise ValueError("PDF_INVALID")
            with tempfile.NamedTemporaryFile(suffix=".pdf") as fp:
                fp.write(raw);fp.flush()
                def render(mode):return subprocess.run(["pdftotext",mode,"-f","1","-l","8",fp.name,"-"],capture_output=True,check=True,timeout=25).stdout.decode("utf-8").split("\f")
                layout=render("-layout");scores=score_proof(layout,s);stats=defense(layout,s,scores);rawpages=render("-raw")
                try:proof=P["parse_participation"](rawpages,s)
                except ValueError:proof=P["parse_layout_participation"](layout,rawpages,s)
            out.append({"gameId":s["gameId"],"source":stats,"participation":{"gameId":s["gameId"],"date":s["date"],"scores":scores,**proof}})
        except Exception as e:
            out.append({"gameId":s["gameId"],"error":str(e) if isinstance(e,ValueError) and re.fullmatch(r"[A-Z_]+",str(e)) else type(e).__name__})
        time.sleep(.25)
    return out
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
