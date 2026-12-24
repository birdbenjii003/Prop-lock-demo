"""Two bounded LSU school-PDF batches; each downloader invocation at most eight."""
import json,re,runpy,sys
from pathlib import Path
M=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion.py")))
def extract(pages,sample):
    found=[i for i,p in enumerate(pages[:2]) if re.search(r"score\s+by\s+quarters",p,re.I)]
    if len(found)!=1:raise ValueError("SCORE_PAGE_AMBIGUOUS")
    return M["extract"](pages[found[0]:],sample)
def collect(eligible):
    if len(eligible)>14 or len({s["gameId"] for s in eligible})!=len(eligible):raise ValueError("REQUEST_BUDGET_EXCEEDED")
    for s in eligible:
        if not re.fullmatch(r"https://static\.lsusports\.net/assets/docs/fb/(24|25)stats/ls\d{2}\.pdf",s["url"],re.I):raise ValueError("NON_SCHOOL_URL")
    fn=M["collect"]
    original=fn.__globals__["extract"]
    try:
        fn.__globals__["extract"]=extract
        return fn(eligible[:8])+fn(eligible[8:])
    finally:fn.__globals__["extract"]=original
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
