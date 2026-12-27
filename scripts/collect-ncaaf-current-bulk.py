#!/usr/bin/env python3
"""Private quantitative source validation; no raw archive publication."""
import csv,hashlib,io,json,os,pathlib,re,sys,urllib.request
SOURCE="sportsdataverse/sportsdataverse-data"
TAGS={"player":"espn_cfb_player_box","team":"espn_cfb_team_box","schedule":"espn_cfb_schedules"}
PREFIX={"player":"player_box","team":"team_box","schedule":"cfb_schedule"}
requests=0
def get(url,limit,metadata=False):
    global requests
    requests+=1
    if requests>9:raise ValueError("REQUEST_BUDGET_EXCEEDED")
    req=urllib.request.Request(url,headers={"User-Agent":"PropLock private historical validation/1.0","Accept":"*/*"})
    token=os.environ.get("GITHUB_TOKEN")
    if metadata and token:req.add_unredirected_header("Authorization","Bearer "+token)
    with urllib.request.urlopen(req,timeout=60) as res:raw=res.read(limit+1)
    if len(raw)>limit:raise ValueError("ASSET_TOO_LARGE")
    return raw
def main(out):
    manifest={};seasons={str(y):{} for y in (2025,2026)}
    for kind,tag in TAGS.items():
        meta=json.loads(get(f"https://api.github.com/repos/{SOURCE}/releases/tags/{tag}",2_000_000,True))
        if meta.get("tag_name")!=tag:raise ValueError("RELEASE_TAG_MISMATCH")
        for year in (2025,2026):
            # Schedule naming is published in the release. No guessed asset download.
            names=[f"{PREFIX[kind]}_{year}.csv"]
            if kind=="schedule":names.extend([f"schedule_{year}.csv",f"cfb_schedules_{year}.csv",f"espn_cfb_schedule_{year}.csv"])
            eligible=[a for a in meta["assets"] if a["name"] in names]
            if len(eligible)!=1:raise ValueError("ASSET_NOT_UNIQUE:"+kind+":"+str(year)+":"+str([a["name"] for a in meta["assets"] if str(year) in a["name"]]))
            a=eligible[0];name=a["name"];url=f"https://github.com/{SOURCE}/releases/download/{tag}/{name}"
            if a.get("browser_download_url")!=url or not re.fullmatch(r"sha256:[0-9a-f]{64}",a.get("digest") or "") or not 0<a["size"]<=30_000_000:raise ValueError("UNVERIFIED_ASSET:"+name)
            raw=get(url,30_000_000);h=hashlib.sha256(raw).hexdigest()
            if len(raw)!=a["size"] or h!=a["digest"][7:]:raise ValueError("PUBLISHED_DIGEST_CONFLICT:"+name)
            rd=csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
            if not rd.fieldnames or len(set(rd.fieldnames))!=len(rd.fieldnames):raise ValueError("CSV_SCHEMA_CONFLICT")
            arr=[]
            for r in rd:
                if None in r:raise ValueError("CSV_ROW_WIDTH_CONFLICT")
                arr.append({k:v for k,v in r.items() if v not in ("",None)})
            if not arr:raise ValueError("EMPTY_ASSET:"+name)
            manifest[name]={"sha256":h,"size":len(raw),"rows":len(arr),"updatedAt":a["updated_at"]}
            print("CFB_BULK_SCHEMA",json.dumps({"kind":kind,"season":year,"asset":name,"columns":rd.fieldnames,"rows":len(arr),"updatedAt":a["updated_at"]}))
            seasons[str(year)][kind]=arr
    q={"source":"SPORTSDATAVERSE_ESPN_CFB_PRIVATE","attribution":"Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; upstream ESPN terms separately apply.","assets":manifest,"seasons":seasons,"requests":requests}
    pathlib.Path(out).write_text(json.dumps(q,separators=(",",":")))
    print("CFB_BULK_ACQUIRED",json.dumps({"requests":requests,"paidRequests":0,"assets":manifest}))
if __name__=="__main__":main(sys.argv[1])
