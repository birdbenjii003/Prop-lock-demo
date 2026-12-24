"""School-only batch; permit a leading cover page, not an unverified score."""
import json,re,runpy,sys
from pathlib import Path
M=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion.py")))
# Team-name variants are exact and scoped to the already verified team IDs.
ALIASES={"239":("Miami","Miami (Fla.)"),"344":("Mississippi State","Mississippi St"),"58":("South Florida","South Fla"),"145":("Mississippi",)}
def normalize(pages,sample):
    out=list(pages)
    for canonical,team in sample["teams"].items():
        for alias in (("Miami","Miami (Fla.)") if canonical=="Miami (FL)" else ALIASES.get(team,())):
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
    # Reuse the previously bounded PDF downloader. Change only the extraction
    # function in its isolated module namespace for this process.
    for s in eligible:
        if not re.fullmatch(r"https://floridagators\.com/documents/download/\d{4}/\d{1,2}/\d{1,2}/[^/?#]+\.pdf",s["url"],re.I):raise ValueError("NON_SCHOOL_URL")
    fn=M["collect"]
    original=fn.__globals__["extract"]
    try:
        fn.__globals__["extract"]=extract
        return fn(eligible)
    finally:fn.__globals__["extract"]=original
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
