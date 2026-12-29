#!/usr/bin/env python3
"""Recreate the exact validated but unapproved NBA replacement, privately."""
import argparse,importlib.util,json,pathlib,tempfile
from pinned_release_assets import fetch_exact,preflight
ROOT=pathlib.Path(__file__).resolve().parents[1]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,ROOT/"scripts"/path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
collector=module("nba_collector","collect-nba-sdv-history.py")
recovery=module("nba_recovery","recover-nba-approved-private.py")
PREFIX={"box":"player_box","schedule":"nba_schedule"}
def flat_pin(pin):
    if pin["status"]!="VALIDATED_CANDIDATE_CONTINUITY_UNPROVEN":raise ValueError("CANDIDATE_STATUS_CHANGED")
    assets={}
    for year in (2026,2027):
        for kind,tag in collector.TAGS.items():
            name=f"{PREFIX[kind]}_{year}.csv";a=pin["assets"][str(year)][kind]
            if a["url"]!=f"https://github.com/{collector.SOURCE}/releases/download/{tag}/{name}":raise ValueError("CANDIDATE_URL_CHANGED")
            assets[name]={k:a[k] for k in ("size","sha256","updatedAt")}
    return {**pin,"assets":assets}
def main():
    p=argparse.ArgumentParser();g=p.add_mutually_exclusive_group(required=True)
    g.add_argument("--raw-dir",type=pathlib.Path);g.add_argument("--fetch-public",action="store_true");g.add_argument("--metadata-only",action="store_true")
    p.add_argument("--out",type=pathlib.Path);a=p.parse_args()
    if bool(a.out)==a.metadata_only:raise ValueError("PRIVATE_OUTPUT_REQUIRED_EXCEPT_METADATA_ONLY")
    pin=flat_pin(json.loads((ROOT/"data/nba/current-private-20261229-candidate.json").read_text()))
    requests=0
    if a.raw_dir:
        raw=recovery.reconstruct(a.raw_dir,pin,collector)
    else:
        def get(url,limit,metadata):
            nonlocal requests
            requests+=1
            if requests>6:raise ValueError("PUBLIC_REQUEST_LIMIT")
            return collector.fetch(url,limit)
        if a.metadata_only:
            preflight(collector.SOURCE,collector.TAGS,PREFIX,pin["assets"],get)
            print("NBA_PINNED_REPLACEMENT_METADATA",json.dumps({"status":"EXACT_RELEASE_METADATA_AVAILABLE","requests":requests,"paidRequests":0,"archiveRetained":False}));return
        parts,_=fetch_exact(collector.SOURCE,collector.TAGS,PREFIX,pin["assets"],get)
        with tempfile.TemporaryDirectory(prefix="nba-candidate-") as tmp:
            d=pathlib.Path(tmp)
            for year,kinds in parts.items():
                for kind,raw in kinds.items():(d/f"{PREFIX[kind]}_{year}.csv").write_bytes(raw)
            raw=recovery.reconstruct(d,pin,collector)
    recovery.preserve(raw,a.out,pin)
    print("NBA_PINNED_REPLACEMENT_INPUT",json.dumps({"status":"EXACT_CANDIDATE_BYTES_RETAINED","normalizedSha256":pin["normalizedSha256"],"rows":pin["rows"],"requests":requests,"paidRequests":0,"promotionAllowed":False,"continuityVerified":False}))
if __name__=="__main__":main()
