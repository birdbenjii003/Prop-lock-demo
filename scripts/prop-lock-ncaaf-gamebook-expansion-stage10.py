"""One-game exact team-label recovery; never change scores or player identities."""
import json,re,runpy,sys
from pathlib import Path
M=runpy.run_path(str(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion-stage9.py")))
S=json.loads(Path(__file__).with_name("prop-lock-ncaaf-gamebook-expansion-stage9.json").read_text())
S=next(x for x in S if x["date"]=="2024-11-09")
ALIASES=("Mississippi St.","Mississippi State","Mississippi St")
def normalize(pages,sample):
    if {k:v for k,v in sample.items() if k!="gameId"}!=S or sample.get("gameId")!="401628416":raise ValueError("RECOVERY_SCOPE")
    indices=[i for i,p in enumerate(pages[:2]) if re.search(r"score\s+by\s+quarters",p,re.I)]
    if len(indices)!=1:raise ValueError("SCORE_PAGE_AMBIGUOUS")
    i=indices[0]
    header=pages[i]
    if S["displayDate"] not in header:raise ValueError("GAMEBOOK_SCORE_HEADER_MISSING")
    found=[]
    for label in ALIASES:
        for m in re.finditer(r"^\s*("+re.escape(label)+r")\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$",header,re.M|re.I):
            found.append((label,m))
    t=re.findall(r"^\s*Tennessee\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$",header,re.M|re.I)
    if len(found)!=1 or len(t)!=1:raise ValueError("RIVALRY_SCORE_LABEL_NOT_VERIFIED")
    label,m=found[0]
    scores=list(map(int,m.groups()[1:]))
    if sum(scores[:4])!=14 or scores[-1]!=14 or sum(map(int,t[0][:4]))!=33 or int(t[0][-1])!=33:raise ValueError("RIVALRY_SCORE_TOTAL_CONFLICT")
    if label==ALIASES[0]:raise ValueError("DIFFERENT_ROOT_CAUSE")
    print("NCAAF_STAGE10_ROOT_CAUSE "+json.dumps({"reason":"EXACT_TEAM_LABEL_ALIAS","sourceLabel":label,"manifestLabel":ALIASES[0],"scores":[14,33]}),file=sys.stderr)
    out=list(pages)
    start,end=m.span(1)
    out[i]=header[:start]+ALIASES[0]+header[end:]
    for j in range(i+1,len(out)):
        if not re.search(r"Defensive Statistics report",out[j],re.I):continue
        # Only full team-heading lines; never modify player names or stat fields.
        for alias in ALIASES[1:]:
            out[j]=re.sub(r"^([ \t]*)"+re.escape(alias)+r"([ \t]*)$",lambda x:x[1]+ALIASES[0]+x[2],out[j],flags=re.M|re.I)
    return out
def extract(pages,sample):
    q=M["extract"](normalize(pages,sample),sample)
    q["scoreAliasVerified"]=True
    return q
def collect(eligible):
    if len(eligible)!=1 or {k:v for k,v in eligible[0].items() if k!="gameId"}!=S or eligible[0].get("gameId")!="401628416":raise ValueError("RECOVERY_SCOPE")
    fn=M["M"]["collect"]
    original=fn.__globals__["extract"]
    try:
        fn.__globals__["extract"]=extract
        return fn(eligible)
    finally:fn.__globals__["extract"]=original
if __name__=="__main__":json.dump(collect(json.load(open(sys.argv[1]))),sys.stdout)
