#!/usr/bin/env python3
"""Recreate the validated private archive with the original cutoff and exact bytes."""
import datetime as dt,hashlib,importlib.util,json,pathlib,sys
ROOT=pathlib.Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location("bulk",ROOT/"scripts/collect-ncaab-private-bulk.py")
bulk=importlib.util.module_from_spec(spec);spec.loader.exec_module(bulk)
pin=json.loads((ROOT/"data/ncaab/current-private-20261227-pin.json").read_text())
def main(out,gapsout):
    raw,manifest=bulk.assets()
    if set(manifest)!=set(pin['assets']):raise ValueError('PINNED_ASSET_SCOPE_CHANGED')
    # Mutable release asset digests can advance. The new raw assets are still
    # verified by bulk.assets(); only exact normalized reconstruction is admitted.
    changed=[name for name,a in manifest.items() if any(a[k]!=pin['assets'][name][k] for k in ('sha256','size'))]
    rows=[];games=[];evidence=[];coverage=[];gaps=[]
    for year,d in raw.items():
        rr,g,e,c=bulk.normalize(d,year,dt.date.fromisoformat(pin["cutoff"]))
        expected=next(x for x in pin['coverage'] if x['season']==year)
        missing={x['gameId'] for x in expected['missingExamples'] if x['reason']=='TEAM_BOX_COVERAGE_GAP'}
        rr=[r for r in rr if r['gameId'] not in missing];g=[x for x in g if x['id'] not in missing];e=[x for x in e if x[0] not in missing]
        if len(rr)!=expected['rows'] or len(g)!=expected['games'] or len(e)!=expected['games']:raise ValueError('PINNED_NORMALIZED_COVERAGE_CHANGED')
        rows.extend(rr);games.extend(g);evidence.extend(e);coverage.append(expected)
        for r in bulk.table(d["schedule"],"schedule"):
            gid=bulk.ident(r["game_id"])
            if gid not in missing:continue
            if r['status_type_name']!='STATUS_FINAL' or bulk.flag(r['status_type_completed']) is not True:raise ValueError('PINNED_SCHOOL_GAME_FINALITY_CHANGED')
            t=bulk.tip(r);h,a=bulk.ident(r["home_id"]),bulk.ident(r["away_id"])
            gaps.append({"id":gid,"date":t.astimezone(bulk.EAST).date().isoformat(),"start":t.isoformat(timespec="milliseconds").replace("+00:00","Z"),"home":h,"away":a,"status":"FINAL","neutralSite":bulk.flag(r.get("neutral_site")),"periods":bulk.num(r["status_period"],12),"scores":{h:bulk.num(r["home_score"]),a:bulk.num(r["away_score"])}})
    if coverage!=pin["coverage"] or bulk.reqs!=9:raise ValueError("PINNED_COVERAGE_CHANGED")
    snapshot={"schemaVersion":1,"source":"SPORTSDATAVERSE_ESPN_NCAAB_PRIVATE","attribution":"Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; upstream ESPN terms separately apply. Private research only.","cutoff":pin["cutoff"],"assets":pin["assets"],"coverage":coverage,"rows":rows,"games":games,"teamEvidence":evidence}
    with open(out,"w",encoding="utf-8") as f:json.dump(snapshot,f,separators=(",",":"),ensure_ascii=False)
    with open(out,"rb") as f:sha=hashlib.file_digest(f,"sha256").hexdigest()
    if sha!=pin["normalizedSha256"]:raise ValueError("NORMALIZED_PIN_MISMATCH")
    if len(gaps)!=2:raise ValueError("GAP_MANIFEST_CHANGED")
    pathlib.Path(gapsout).write_text(json.dumps(gaps,separators=(",",":")))
    print("NCAAB_PRIVATE_RETAINED_PIN_PASS",json.dumps({"sha256":sha,"games":len(games),"rows":len(rows),"requests":bulk.reqs,"changedRawAssets":changed,"normalizedSnapshotExact":True,"paidRequests":0}))
if __name__=="__main__":main(sys.argv[1],sys.argv[2])
