"""One-game recovery for a source-confirmed ranked team label; no score changes."""
import json,re,runpy,sys
from pathlib import Path
M=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion.py")))
S=next(x for x in json.loads(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion-stage12.json").read_text()) if x["date"]=="2025-09-20")
S["teams"]["Miami (FL)"]="2390"
S["gameId"]="401752709"
LABEL="#4/#6 Miami (FL)"
def normalize(pages,sample):
    if sample!=S:raise ValueError("RECOVERY_SCOPE")
    indices=[i for i,p in enumerate(pages[:2]) if re.search(r"score\s+by\s+quarters",p,re.I)]
    if len(indices)!=1:raise ValueError("SCORE_PAGE_AMBIGUOUS")
    out=list(pages[indices[0]:]);header=out[0]
    if S["displayDate"] not in header:raise ValueError("GAMEBOOK_SCORE_HEADER_MISSING")
    def find(label):
        return list(re.finditer(r"^([ \t]*)("+re.escape(label)+r")[ \t]+(\d+)[ \t]+(\d+)[ \t]+(\d+)[ \t]+(\d+)[ \t]+(\d+)[ \t]*$",header,re.M|re.I))
    a,b=find(LABEL),find("Florida")
    if len(a)!=1 or len(b)!=1 or find("Miami (FL)"):raise ValueError("RANKED_LABEL_NOT_UNIQUE")
    for match,score in ((a[0],26),(b[0],7)):
        v=list(map(int,match.groups()[2:]))
        if sum(v[:4])!=score or v[-1]!=score:raise ValueError("RANKED_LABEL_SCORE_CONFLICT")
    start,end=a[0].span(2)
    out[0]=header[:start]+"Miami (FL)"+header[end:]
    n=0
    for j in range(1,len(out)):
        if not re.search(r"Defensive Statistics report",out[j],re.I):continue
        out[j],count=re.subn(r"^([ \t]*)"+re.escape(LABEL)+r"([ \t]*)$",lambda x:x[1]+"Miami (FL)"+x[2],out[j],flags=re.M|re.I)
        n+=count
    if n!=1:raise ValueError("RANKED_DEFENSIVE_LABEL_NOT_UNIQUE")
    print("NCAAF_STAGE14_ROOT_CAUSE "+json.dumps({"reason":"EXACT_RANKED_TEAM_LABEL","sourceLabel":LABEL,"scores":[7,26]}),file=sys.stderr)
    return out
def extract(pages,sample):
    q=M["extract"](normalize(pages,sample),sample)
    q["rankLabelVerified"]=True
    return q
def collect(eligible):
    if eligible!=[S]:raise ValueError("RECOVERY_SCOPE")
    fn=M["collect"]
    original=fn.__globals__["extract"]
    try:
        fn.__globals__["extract"]=extract
        return fn(eligible)
    finally:fn.__globals__["extract"]=original
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
