"""Produce a deterministic private normalized archive from the exact verified source revision."""
import csv,hashlib,json,runpy,sys
from pathlib import Path
p=Path(__file__)
m=json.loads((p.parent.parent/"data/nhl/trait-peer-2025-manifest.json").read_text())
src=runpy.run_path(str(p.with_name("nhl-trait-history-depth.py")))
def main():
    root=Path(sys.argv[1]);out=Path(sys.argv[2]);files={}
    for name,expected in m["assets"].items():
        f=root/name
        if hashlib.sha256(f.read_bytes()).hexdigest()!=expected:raise ValueError("PINNED_SOURCE_CHANGED:"+name)
        with f.open(encoding="utf-8-sig",newline="") as h:files[name]=list(csv.DictReader(h))
    sch=files["nhl_schedule_2025.csv"]
    sk,s=src["skater_rows"](files["skater_box_2025.csv"],sch,2025)
    goalies,g=src["b"]["season"](files["goalie_box_2025.csv"],sch,2025)
    if s["games"]!=m["games"] or g["matchedBoxGames"]!=m["games"] or len(sk)!=m["skaterRows"] or len(goalies)!=m["goalieRows"]:raise ValueError("SOURCE_COVERAGE_CHANGED")
    for r in goalies:r["position"]="G"
    rows=sorted(sk+goalies,key=lambda r:(r["date"],r["gameId"],r["playerId"]))
    if len(rows)!=m["rows"]:raise ValueError("SOURCE_ROWS_CHANGED")
    value={"schemaVersion":1,"source":m["source"],"season":2025,"assets":m["assets"],"rows":rows}
    raw=json.dumps(value,separators=(",",":"),sort_keys=True,ensure_ascii=True).encode("utf-8")
    digest=hashlib.sha256(raw).hexdigest()
    if m["normalizedSha256"] is not None and digest!=m["normalizedSha256"]:raise ValueError("NORMALIZED_DIGEST_CHANGED")
    out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(raw)
    print("NHL_TRAIT_PEER_ARCHIVE_SHA256",digest)
if __name__=="__main__":main()
