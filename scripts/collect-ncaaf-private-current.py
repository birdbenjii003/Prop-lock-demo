#!/usr/bin/env python3
"""Reproduce only the verified 2026 snapshot, privately. No paid provider or archive publication."""
import csv,hashlib,io,json,pathlib,sys,importlib.util
ROOT=pathlib.Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location("bulk",ROOT/"scripts/collect-ncaaf-current-bulk.py")
bulk=importlib.util.module_from_spec(spec)
spec.loader.exec_module(bulk)
pin=json.loads((ROOT/"data/ncaaf/current-private-20261227-pin.json").read_text())
def main(out):
    assets={};season={}
    for kind,tag in bulk.TAGS.items():
        name=f"{bulk.PREFIX[kind]}_2026.csv";p=pin["assets"][name]
        meta=json.loads(bulk.get(f"https://api.github.com/repos/{bulk.SOURCE}/releases/tags/{tag}",2_000_000,True))
        matches=[a for a in meta["assets"] if a["name"]==name]
        if meta.get("tag_name")!=tag or len(matches)!=1:raise ValueError("PINNED_ASSET_NOT_UNIQUE:"+name)
        a=matches[0];url=f"https://github.com/{bulk.SOURCE}/releases/download/{tag}/{name}"
        if a.get("browser_download_url")!=url or a.get("digest")!="sha256:"+p["sha256"] or a.get("size")!=p["size"]:raise ValueError("PINNED_ASSET_CHANGED:"+name)
        raw=bulk.get(url,p["size"])
        if len(raw)!=p["size"] or hashlib.sha256(raw).hexdigest()!=p["sha256"]:raise ValueError("PINNED_BYTES_CHANGED:"+name)
        reader=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
        if not reader.fieldnames or len(set(reader.fieldnames))!=len(reader.fieldnames):raise ValueError("CSV_SCHEMA_CONFLICT")
        rows=[]
        for r in reader:
            if None in r:raise ValueError("CSV_ROW_WIDTH_CONFLICT")
            rows.append({k:v for k,v in r.items() if v not in ("",None)})
        if len(rows)!=p["rows"]:raise ValueError("PINNED_ROW_COUNT_CHANGED:"+name)
        assets[name]=p;season[kind]=rows
    if bulk.requests!=6:raise ValueError("REQUEST_BUDGET_MISMATCH")
    q={"source":"SPORTSDATAVERSE_ESPN_CFB_PRIVATE","attribution":"Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; upstream ESPN terms separately apply.","assets":assets,"seasons":{"2026":season},"requests":bulk.requests}
    pathlib.Path(out).write_text(json.dumps(q,separators=(",",":")))
    print("NCAAF_PRIVATE_CURRENT_ACQUIRED",json.dumps({"requests":bulk.requests,"paidRequests":0,"assets":list(assets)}))
if __name__=="__main__":main(sys.argv[1])
