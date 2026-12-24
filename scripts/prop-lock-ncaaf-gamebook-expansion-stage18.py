"""School-only batch; permit a leading cover page, not an unverified score."""
import json,re,runpy,sys
from pathlib import Path
M=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion.py")))
# Team-name variants are exact and scoped to the already verified team IDs.
ALIASES={"166":("New Mexico State","New Mexico St."),"113":("Massachusetts","UMass"),"344":("Mississippi St.","Mississippi State"),"2572":("Southern Miss.","Southern Miss"),"93":("Murray St.","Murray State"),"2050":("Ball St.","Ball State"),"2433":("ULM","Louisiana Monroe","Louisiana-Monroe"),"2377":("McNeese","McNeese State"),"145":("Ole Miss","Mississippi")}
def normalize(pages,sample):
    out=list(pages)
    for canonical,team in sample["teams"].items():
        for alias in ALIASES.get(team,()):
            if alias.casefold()==canonical.casefold():continue
            # Only replace exact score-row labels and standalone defense headings.
            pattern=r"^([ \t]*)"+re.escape(alias)+r"(?=[ \t]+\d+[ \t]+\d+[ \t]+\d+[ \t]+\d+[ \t]+\d+[ \t]*$)"
            out[0]=re.sub(pattern,lambda m:m[1]+canonical,out[0],flags=re.M|re.I)
            for j in range(1,len(out)):
                if re.search(r"Defensive Statistics report",out[j],re.I):
                    out[j]=re.sub(r"^([ \t]*)"+re.escape(alias)+r"([ \t]*)$",lambda m:m[1]+canonical+m[2],out[j],flags=re.M|re.I)
    return out
def extract(pages,sample):
    # Allow exactly one leading score page within the first two pages.
    found=[i for i,p in enumerate(pages[:2]) if re.search(r"score\s+by\s+quarters",p,re.I)]
    if len(found)!=1:raise ValueError("SCORE_PAGE_AMBIGUOUS")
    return M["extract"](normalize(pages[found[0]:],sample),sample)
def collect(eligible):
    manifest=json.load(open(Path(__file__).with_suffix(".json")))
    if len(eligible)>27 or len({s["gameId"] for s in eligible})!=len(eligible):raise ValueError("REQUEST_BUDGET_EXCEEDED")
    if any(s not in manifest for s in eligible):raise ValueError("UNAPPROVED_MANIFEST_ENTRY")
    fn=M["collect"]
    original=fn.__globals__["extract"]
    try:
        fn.__globals__["extract"]=extract
        return [r for i in range(0,len(eligible),8) for r in fn(eligible[i:i+8])]
    finally:fn.__globals__["extract"]=original
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
