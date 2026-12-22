"""Bounded school-only expansion. Reuse validated parser; preserve partial coverage."""
import json, re, subprocess, sys, tempfile, time, runpy
from pathlib import Path
from urllib.request import Request,urlopen
BASE=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-turnovers.py")))
def extract(pages,sample,verified_own_fumbles=None):
    # Some official defense reports span two pages. Strip only known page
    # furniture; keep rows and reconcile complete totals using the old parser.
    chosen=[]
    for page in pages[1:]:
        if re.search(r"Defensive Statistics report",page,re.I):
            if sample["displayDate"] not in page:raise ValueError("DEFENSIVE_PAGE_IDENTITY")
            chosen.append(page)
        elif chosen:break
    if not chosen:raise ValueError("DEFENSIVE_PAGE_MISSING")
    combined="Defensive Statistics report\n"+sample["displayDate"]+"\nFULL GAME\n"
    # Require full-game heading in at least one page, never assume partial scope.
    if not any(re.search(r"FULL GAME",p,re.I) for p in chosen):raise ValueError("FULL_GAME_MISSING")
    for p in chosen:
        for line in p.splitlines():
            s=line.strip()
            if not s:continue
            if re.search(r"Defensive Statistics report",s,re.I) or sample["displayDate"] in s or re.match(r"^(Date:|Site:|Stadium:|Attendance:|FULL GAME$|POWERED BY genius sports)",s,re.I):continue
            combined+=s+"\n"
    return BASE["extract"]([pages[0],"","",combined],sample,verified_own_fumbles)
def collect(eligible):
    if len(eligible)>8:raise ValueError("REQUEST_BUDGET_EXCEEDED")
    out=[]
    for sample in eligible:
        try:
            with urlopen(Request(sample["url"],headers={"User-Agent":"PropLock historical research audit/1.0"}),timeout=25) as res:
                if res.status!=200 or not res.url.startswith("https://"):raise ValueError("PDF_SOURCE_UNVERIFIED")
                raw=res.read(8*1024*1024+1)
            if not raw.startswith(b"%PDF-") or len(raw)>8*1024*1024:raise ValueError("PDF_INVALID_OR_TOO_LARGE")
            with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
                f.write(raw);f.flush()
                t=subprocess.run(["pdftotext","-layout","-f","1","-l","8",f.name,"-"],capture_output=True,check=True,timeout=20)
                q=extract(t.stdout.decode("utf-8").split("\f"),sample)
            out.append({"gameId":sample["gameId"],"source":q})
        except Exception as e:
            # No raw text, filenames, player names or secret output.
            reason=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[A-Z_]+(?::[a-zA-Z]+)?",str(e)) else type(e).__name__
            out.append({"gameId":sample["gameId"],"error":reason})
        time.sleep(0.25)
    return out
if __name__=="__main__":
    eligible=json.load(open(sys.argv[1]))
    json.dump(collect(eligible),sys.stdout)
