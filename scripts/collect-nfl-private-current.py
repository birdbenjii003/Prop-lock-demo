#!/usr/bin/env python3
"""Reproduce the tested 2026 cutoff using four free requests, not the 2025 re-audit."""
import csv,datetime as dt,hashlib,importlib.util,json,pathlib,sys
ROOT=pathlib.Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location("weekly",ROOT/"scripts/collect-nfl-current-weekly.py")
weekly=importlib.util.module_from_spec(spec);spec.loader.exec_module(weekly)
pin=json.loads((ROOT/"data/nfl/current-private-20261227-pin.json").read_text())
def main(oldfile,out):
    rows=weekly.acquire("stats_player",["stats_player_week_2026.csv"])["stats_player_week_2026.csv"]
    s=weekly.acquire("schedules",["games.csv"])["games.csv"]
    current,c=weekly.normalize(rows,weekly.schedule_index(s,2026),2026,dt.date.fromisoformat(pin["cutoff"]))
    for k in ("latestCompleteWeek","games","rows","teams","players","lastDate"):
        if c[k]!=pin["current"][k]:raise ValueError("PINNED_CURRENT_COVERAGE_CHANGED:"+k)
    with open(oldfile,newline="",encoding="utf-8-sig") as f:
        rd=csv.DictReader(f)
        if tuple(rd.fieldnames)!=weekly.FIELDS:raise ValueError("RETAINED_SCHEMA_CHANGED")
        old=list(rd)
    if not all(int(r["season"])<2026 for r in old):raise ValueError("OLD_ARCHIVE_OVERLAP")
    with open(out,"w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=weekly.FIELDS,lineterminator="\n");w.writeheader();w.writerows(old);w.writerows(current)
    sha=hashlib.sha256(pathlib.Path(out).read_bytes()).hexdigest()
    if sha!=pin["combinedSha256"] or len(old)+len(current)!=pin["combinedRawRows"] or weekly.reqs!=4:raise ValueError("NFL_PINNED_NORMALIZED_ARCHIVE_CHANGED")
    print("NFL_PRIVATE_CURRENT_PIN_PASS",json.dumps({"sha256":sha,"through":{"season":2026,"week":c["latestCompleteWeek"]},"games":c["games"],"rows":c["rows"],"requests":weekly.reqs,"paidRequests":0}))
if __name__=="__main__":main(sys.argv[1],sys.argv[2])
