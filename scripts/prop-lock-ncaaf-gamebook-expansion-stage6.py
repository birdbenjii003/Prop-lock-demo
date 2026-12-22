"""School-only batch; permit a leading cover page, not an unverified score."""
import json,re,runpy,sys
from pathlib import Path
M=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion.py")))
def extract(pages,sample):
    # Georgia's official Kentucky book has a single cover ahead of the score.
    found=[i for i,p in enumerate(pages[:2]) if re.search(r"score\s+by\s+quarters",p,re.I)]
    if len(found)!=1:raise ValueError("SCORE_PAGE_AMBIGUOUS")
    return M["extract"](pages[found[0]:],sample)
def collect(eligible):
    # Reuse the previously bounded PDF downloader. Change only the extraction
    # function in its isolated module namespace for this process.
    for s in eligible:
        if not re.fullmatch(r"https://georgiadogs\.com/documents/download/\d{4}/\d{1,2}/\d{1,2}/[^/?#]+\.pdf",s["url"],re.I):raise ValueError("NON_SCHOOL_URL")
    fn=M["collect"]
    original=fn.__globals__["extract"]
    try:
        fn.__globals__["extract"]=extract
        return fn(eligible)
    finally:fn.__globals__["extract"]=original
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
