"""One-request feasibility check for a published, explicitly attributed 2026 Ohio State snap table.
Only coverage diagnostics are retained; do not bypass access restrictions or ingest raw premium data."""
import hashlib,json,re,urllib.request,urllib.error
from html.parser import HTMLParser
URL="https://www.elevenwarriors.com/ohio-state-football/2026/11/165934/snap-counts-khary-wilder-jordan-thomas-and-bennett-christian-play-biggest-roles-of-season-as-buckeyes-blow-out"
class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.tables=[];self.table=None;self.row=None;self.cell=None;self.text=[]
    def handle_starttag(self,tag,attrs):
        if tag=="table":self.table=[];self.tables.append(self.table)
        elif tag=="tr" and self.table is not None:self.row=[];self.table.append(self.row)
        elif tag in ("td","th") and self.row is not None:self.cell=[]
    def handle_endtag(self,tag):
        if tag in ("td","th") and self.cell is not None and self.row is not None:
            self.row.append(" ".join("".join(self.cell).split()));self.cell=None
        elif tag=="tr":self.row=None
        elif tag=="table":self.table=None;self.row=None;self.cell=None
    def handle_data(self,data):
        self.text.append(data)
        if self.cell is not None:self.cell.append(data)
def inspect(raw):
    parser=Tables();parser.feed(raw.decode("utf-8","replace"))
    text=" ".join(" ".join(parser.text).split()).casefold().replace("’","'")
    if "courtesy of pff's premium statistics" not in text:return {"status":"PUBLIC_ATTRIBUTION_NOT_VERIFIED"}
    expected=["POS","PLAYER","BSU","TEX","KSU","ILL","IOWA","MD","IU","USC","UO","NU","NEB","UM","TOTAL"]
    def candidate(t):
        return any([x.upper() for x in row]==expected for row in t)
    tables=[t for t in parser.tables if candidate(t)]
    defensive=[]
    for table in tables:
        rr=[r for r in table if len(r)==15 and r[0].upper() in ("DE","DT","DL","LB","CB","S","DB","NB")]
        if rr:defensive.append(rr)
    if len(defensive)!=1:return {"status":"PUBLIC_TABLE_SCHEMA_UNVERIFIED","candidateTables":len(tables),"defensiveTables":len(defensive)}
    seen=set();total=0;games=[0]*12
    for row in defensive[0]:
        key=re.sub(r"[^a-z0-9]","",row[1].lower())
        if not key or key in seen or not all(re.fullmatch(r"\d+",v) for v in row[2:]):return {"status":"TABLE_IDENTITY_OR_VALUE_CONFLICT"}
        values=list(map(int,row[2:]));seen.add(key)
        if sum(values[:-1])!=values[-1] or any(v>200 for v in values[:-1]):return {"status":"TABLE_SEASON_SUM_CONFLICT"}
        for i,n in enumerate(values[:-1]):
            if n>0:games[i]+=1;total+=1
    if min(games)<11 or len(seen)<20:return {"status":"INCOMPLETE_TABLE"}
    return {"status":"PUBLIC_SECONDARY_TABLE_VERIFIED_FOR_IDENTITY_PILOT","sourceGames":12,"reportedPlayers":len(seen),"positivePlayerGameCounts":total,"countsByGame":games}
def main():
    report={"url":URL,"requests":1,"paidRequests":0,"canonicalRowsAdded":0,"rawIndependentChartVerified":False,"calibrationEligible":False}
    try:
        req=urllib.request.Request(URL,headers={"User-Agent":"PropLock research/1.0","Accept":"text/html"})
        with urllib.request.urlopen(req,timeout=20) as resp:
            if resp.geturl()!=URL:raise ValueError("SOURCE_REDIRECT_NOT_ACCEPTED")
            raw=resp.read(2_000_001)
            if len(raw)>2_000_000:raise ValueError("RESPONSE_LIMIT")
        report.update(inspect(raw));report["sha256"]=hashlib.sha256(raw).hexdigest()
    except urllib.error.HTTPError as exc:report.update(status="PUBLIC_SOURCE_ACCESS_UNAVAILABLE",httpStatus=exc.code)
    except Exception as exc:report.update(status="PUBLIC_SOURCE_ACCESS_UNAVAILABLE",reason=str(exc)[:150])
    print("NCAAF_OHIO_STATE_PUBLIC_SNAP_PROBE",json.dumps(report,separators=(",",":")))
if __name__=="__main__":main()
