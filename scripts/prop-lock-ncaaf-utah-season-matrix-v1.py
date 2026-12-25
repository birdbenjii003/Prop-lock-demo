"""One official source; cache extracted participation pages before parsing."""
import json,re,sys,tempfile,subprocess
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import urlparse
MANIFEST=json.loads(Path(__file__).with_suffix(".json").read_text())
COLUMNS=["UCLA","CPO","UW","TTU","WVU","ASU","BYU","CU","UC","BAYLOR","KSTATE","KU"]
def extract(dest):
    url=MANIFEST["url"]
    with urlopen(Request(url,headers={"User-Agent":"PropLock historical participation audit/1.0"}),timeout=35) as r:
        end=urlparse(r.url)
        if end.scheme!="https" or not(end.hostname=="utahutes.com" or "utahutes.com" in end.path and end.hostname in {"s3.us-east-2.amazonaws.com","s3.amazonaws.com"} or (end.hostname or "").endswith(".cloudfront.net") and "_13__Nebraska.pdf" in end.path):raise ValueError("UNVERIFIED_SOURCE_REDIRECT")
        raw=r.read(32*1024*1024+1)
    if not raw.startswith(b"%PDF-") or len(raw)>32*1024*1024:raise ValueError("SOURCE_PDF_INVALID")
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(raw);f.flush()
        x=subprocess.run(["pdftotext","-layout",f.name,"-"],capture_output=True,check=True,timeout=40).stdout.decode("utf-8")
    pages=x.split("\f")
    # Source layout only, not re-fetch on a parsing error.
    selected=[p for p in pages if re.search(r"GAME\s+PARTICIPATION",p,re.I) and "UCLA" in p and ("GP-GS" in p or "GP/GS" in p or "START" in p)]
    if not selected:raise ValueError("PARTICIPATION_LAYOUT_NOT_FOUND")
    Path(dest).parent.mkdir(parents=True,exist_ok=True);Path(dest).write_text("\f".join(selected))
def parse(text):
    rows=[];unparsed=[];headers=0
    token=r"(?:START|XXX|\.{2,}|…|\u2014)"
    pattern=re.compile(r"^\s*(\d{1,2})\s+(.+?)\s+(\d+)\s*[/\-]\s*(\d+)\s+("+token+r"(?:\s+"+token+r"){11})\s*$",re.I)
    for page in text.split("\f"):
        started=False
        for line in page.splitlines():
            upper=line.upper()
            if "PLAYER" in upper and all(re.search(r"\b"+c+r"\b",upper) for c in COLUMNS):
                headers+=1;started=True;continue
            if not started:continue
            if not re.match(r"^\s*\d{1,2}\s+\S+",line):continue
            hit=pattern.fullmatch(line)
            if not hit:
                if re.search(r"\d+\s*[/\-]\s*\d+",line):unparsed.append(line.strip()[:220])
                continue
            j,name,gp,gs,status=hit.groups()
            states=["START" if s.upper()=="START" else "PLAYED" if s.upper()=="XXX" else "NOT_LISTED_PLAYING" for s in status.split()]
            if int(gp)!=sum(s!="NOT_LISTED_PLAYING" for s in states) or int(gs)!=states.count("START"):raise ValueError("PARTICIPATION_COUNT_CONFLICT:"+name)
            rows.append({"name":name.strip(),"jersey":int(j),"gp":int(gp),"gs":int(gs),"states":states})
    if not headers or len(rows)<60 or unparsed or len({(r["name"].casefold(),r["jersey"]) for r in rows})!=len(rows):
        print(json.dumps({"headers":headers,"rows":len(rows),"unparsed":unparsed[:6]}),file=sys.stderr);raise ValueError("INCOMPLETE_MATRIX_PARSE")
    return {"columns":COLUMNS,"rows":rows,"headers":headers}
if __name__=="__main__":
    if sys.argv[1]=="extract":extract(sys.argv[2])
    elif sys.argv[1]=="parse":json.dump(parse(Path(sys.argv[2]).read_text()),sys.stdout)
    else:raise ValueError("INVALID_COMMAND")
