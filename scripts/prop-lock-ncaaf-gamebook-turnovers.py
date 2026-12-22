"""Read explicit numeric NCAA gamebook defensive stats; no dash-to-zero coercion."""
import json, re, subprocess, tempfile, sys
from urllib.request import Request, urlopen
SAMPLES=[
 {"date":"2024-09-14","displayDate":"Sep 14, 2024","teams":{"Alabama":"333","Wisconsin":"275"},"scores":{"Alabama":42,"Wisconsin":10},"url":"https://rolltide.com/documents/download/2024/9/14/Alabama_42_Wisconsin_10_Game_Book.PDF"},
 {"date":"2025-11-15","displayDate":"Nov 15, 2025","teams":{"Oklahoma":"201","Alabama":"333"},"scores":{"Oklahoma":23,"Alabama":21},"url":"https://soonersports.com/documents/download/2025/11/16/OU_23__UA_21_-_Final.PDF"},
]
def n(s):
    if not re.fullmatch(r"\d+",s): raise ValueError("NON_NUMERIC_COUNT")
    return int(s)
def pair(s,half=False):
    m=re.fullmatch(r"(\d+(?:\.\d+)?)-(-?\d+)" if half else r"(\d+)-(-?\d+)",s)
    if not m: raise ValueError("NON_NUMERIC_PAIR")
    return (float(m[1]) if half else int(m[1]),int(m[2]))
def stat_tail(t, verified_own_fumble_yards=None):
    if len(t)!=11: raise ValueError("DEFENSIVE_COLUMN_COUNT")
    solo,ast,total=map(n,t[:3])
    if solo+ast!=total: raise ValueError("TACKLE_TOTAL_CONFLICT")
    pair(t[3],True);pair(t[4],True);n(t[5])
    fr,fr_yards=pair(t[6]);ints,int_yards=pair(t[7])
    for field in t[8:]: n(field)
    if (not fr and fr_yards!=0 and fr_yards!=verified_own_fumble_yards) or (not ints and int_yards!=0): raise ValueError("ZERO_COUNT_YARDS_CONFLICT")
    return {"defensiveRecoveries":fr,"interceptions":ints,"interceptionYards":int_yards}
def extract(pages,sample,verified_own_fumbles=None):
    verified_own_fumbles=dict(verified_own_fumbles or {})
    if len(pages)<4: raise ValueError("GAMEBOOK_PAGES_MISSING")
    first=pages[0]
    if sample["displayDate"] not in first or not re.search(r"score\s+by\s+quarters",first,re.I): raise ValueError("GAMEBOOK_SCORE_HEADER_MISSING")
    for team,score in sample["scores"].items():
        m=re.findall(r"^\s*"+re.escape(team)+r"\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*$",first,re.I|re.M)
        if len(m)!=1 or sum(map(int,m[0][:4]))!=score or int(m[0][-1])!=score: raise ValueError("GAMEBOOK_SCORE_CONFLICT")
    page=pages[3]
    if sample["displayDate"] not in page or not re.search(r"Defensive Statistics report",page,re.I) or not re.search(r"FULL GAME",page,re.I): raise ValueError("DEFENSIVE_PAGE_IDENTITY")
    rows=[];totals={};header=False;team=None;unassigned={}
    for line in page.splitlines():
        line=line.strip();words=line.split()
        if not words: continue
        found=[name for name in sample["teams"] if name.casefold()==line.casefold()]
        if found: team=sample["teams"][found[0]];header=False;continue
        if team and re.search(r"^#\s+Name\s+Solo\s+Ast\s+Total\s+Sacks-Yds\s+TFL-Yds\s+FF\s+FR-Yds\s+Int-Yds\s+BrUp\s+Blks\s+QBH$",line,re.I):
            if header:raise ValueError("DUPLICATE_DEFENSE_HEADER")
            header=True;continue
        if not header:continue
        if words[0].casefold().rstrip(":")=="totals":
            if team in totals:raise ValueError("DUPLICATE_DEFENSE_TOTAL")
            totals[team]=stat_tail(words[-11:]);header=False;continue
        if words[0].casefold()=="team" or (len(words)>1 and words[1].casefold()=="team" and not words[0].isdigit()):
            vals=stat_tail(words[-11:]);unassigned[team]={k:unassigned.get(team,{}).get(k,0)+v for k,v in vals.items()};continue
        if len(words)<13 or not re.fullmatch(r"\d{1,2}",words[0]):raise ValueError("UNEXPECTED_DEFENSIVE_ROW")
        name=" ".join(words[1:-11])
        if not name:raise ValueError("PLAYER_NAME_MISSING")
        key=(team,name,words[0])
        allowed=verified_own_fumbles.pop(key,None)
        if allowed is not None and pair(words[-5])!=(0,allowed):raise ValueError("OWN_FUMBLE_ROW_CONFLICT")
        rows.append({"team":team,"name":name,"jersey":words[0],"stats":stat_tail(words[-11:],allowed)})
    if verified_own_fumbles:raise ValueError("OWN_FUMBLE_ROW_MISSING")
    if set(totals)!=set(sample["teams"].values()):raise ValueError("DEFENSIVE_TEAM_TOTALS_MISSING")
    seen=set()
    for r in rows:
        key=(r["team"],r["name"].casefold())
        if key in seen:raise ValueError("DUPLICATE_DEFENDER")
        seen.add(key)
    for t,total in totals.items():
        teamrows=[r for r in rows if r["team"]==t]
        if not teamrows:raise ValueError("DEFENSE_PLAYER_ROWS_MISSING")
        for k,v in total.items():
            if sum(r["stats"][k] for r in teamrows)+unassigned.get(t,{}).get(k,0)!=v:raise ValueError("DEFENSIVE_TOTAL_RECONCILIATION:"+k)
    return {"date":sample["date"],"scores":{sample["teams"][n]:v for n,v in sample["scores"].items()},"rows":rows,"totals":totals,"unassigned":unassigned}
def main():
    out=[]
    for sample in SAMPLES:
        with urlopen(Request(sample["url"],headers={"User-Agent":"PropLock historical research audit/1.0"}),timeout=25) as res:
            if res.status!=200 or not res.url.startswith("https://"):raise ValueError("PDF_SOURCE_UNVERIFIED")
            raw=res.read(8*1024*1024+1)
        if not raw.startswith(b"%PDF-") or len(raw)>8*1024*1024:raise ValueError("PDF_INVALID_OR_TOO_LARGE")
        with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
            f.write(raw);f.flush()
            result=subprocess.run(["pdftotext","-layout","-f","1","-l","4",f.name,"-"],capture_output=True,check=True,timeout=15)
            out.append(extract(result.stdout.decode("utf-8").split("\f"),sample))
    json.dump(out,sys.stdout)
if __name__=="__main__":
    try:main()
    except Exception as e:
        print("NCAAF_GAMEBOOK_SOURCE_FAILED:"+type(e).__name__+":"+str(e)[:140],file=sys.stderr);sys.exit(1)
