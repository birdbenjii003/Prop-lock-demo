"""Single-game investigation: own-team recovery yardage is not defensive recovery count."""
import json,re,runpy,subprocess,sys,tempfile
from pathlib import Path
from urllib.request import Request,urlopen
M=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion.py")))
TARGET="401752665"
def verified_extract(pages,sample):
    if sample.get("gameId")!=TARGET or sample.get("date")!="2025-08-30" or sample.get("teams")!={"Alabama":"333","Florida St.":"52"} or sample.get("scores")!={"Alabama":17,"Florida St.":31}:raise ValueError("WRONG_RECOVERY_SCOPE")
    # Require the independently labeled full-game play-by-play page and exact
    # same-team recovery event, not just the ambiguous defensive table.
    matching=[]
    for page in pages[1:]:
        if not re.search(r"Play By Play report",page,re.I) or sample["displayDate"] not in page:continue
        flat=" ".join(page.split())
        matching.extend(re.findall(r"#15 T\.Simpson sacked.{0,200}?fumble by #15 T\.Simpson recovered by ALA #72 P\.Brailsford at FSU35 #72 P\.Brailsford return 13 yards to the FSU22",flat,re.I))
    if len(matching)!=1:raise ValueError("OWN_FUMBLE_PLAY_UNVERIFIED")
    # The source assigns return yards to the offensive player, not a defensive
    # recovery. No yards are rewritten, no counts inferred, no other exceptions.
    return M["extract"](pages,sample,{("333","Parker Brailsford","72"):13})
def collect(sample):
    with urlopen(Request(sample["url"],headers={"User-Agent":"PropLock historical research audit/1.0"}),timeout=25) as res:
        if res.status!=200 or not res.url.startswith("https://"):raise ValueError("PDF_SOURCE_UNVERIFIED")
        raw=res.read(8*1024*1024+1)
    if not raw.startswith(b"%PDF-") or len(raw)>8*1024*1024:raise ValueError("PDF_INVALID_OR_TOO_LARGE")
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(raw);f.flush()
        t=subprocess.run(["pdftotext","-layout","-f","1","-l","20",f.name,"-"],capture_output=True,check=True,timeout=25)
    return verified_extract(t.stdout.decode("utf-8").split("\f"),sample)
if __name__=="__main__":
    sample=json.load(open(sys.argv[1]))
    try:json.dump({"gameId":TARGET,"source":collect(sample),"ownTeamRecoveryVerified":True},sys.stdout)
    except Exception as e:
        print("NCAAF_STAGE5_SOURCE_FAILED:"+str(e) if isinstance(e,ValueError) else "NCAAF_STAGE5_SOURCE_FAILED:"+type(e).__name__,file=sys.stderr);sys.exit(1)
