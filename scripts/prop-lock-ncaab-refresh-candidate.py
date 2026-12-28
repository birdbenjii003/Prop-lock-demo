#!/usr/bin/env python3
"""Reconstruct the previous NCAAB pin, then validate the updated publication once."""
import datetime as dt
import hashlib
import importlib.util
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("bulk", ROOT / "scripts/collect-ncaab-private-bulk.py")
bulk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bulk)
pin = json.loads((ROOT / "data/ncaab/current-private-20261227-pin.json").read_text())
SCHOOL_IDS = {"401823003", "401928625"}


def snapshot(cutoff, assets, coverage, rows, games, evidence):
    return {"schemaVersion": 1, "source": "SPORTSDATAVERSE_ESPN_NCAAB_PRIVATE",
            "attribution": "Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; upstream ESPN terms separately apply. Private research only.",
            "cutoff": cutoff, "assets": assets, "coverage": coverage, "rows": rows, "games": games, "teamEvidence": evidence}


def encode(s):
    return json.dumps(s, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def main(previous_file, current_file, gaps_file):
    raw, assets = bulk.assets()
    cutoff = dt.datetime.now(bulk.EAST).date()
    old_cutoff = dt.date.fromisoformat(pin["cutoff"])
    if cutoff < old_cutoff:
        raise ValueError("CUTOFF_REGRESSION")
    rows, games, evidence, coverage, gaps = [], [], [], [], []
    for year, d in raw.items():
        rr, gg, ee, cc = bulk.normalize(d, year, cutoff)
        rows.extend(rr); games.extend(gg); evidence.extend(ee); coverage.append(cc)
        for r in bulk.table(d["schedule"], "schedule"):
            gid = bulk.ident(r["game_id"])
            if gid not in SCHOOL_IDS:
                continue
            t = bulk.tip(r); h = bulk.ident(r["home_id"]); a = bulk.ident(r["away_id"])
            if (not t or r["status_type_name"] != "STATUS_FINAL" or bulk.flag(r["status_type_completed"]) is not True
                    or not h or not a or h == a):
                raise ValueError("RECOVERY_SCHEDULE_IDENTITY")
            gaps.append({"id": gid, "date": t.astimezone(bulk.EAST).date().isoformat(),
                         "start": t.isoformat(timespec="milliseconds").replace("+00:00", "Z"), "home": h, "away": a,
                         "status": "FINAL", "neutralSite": bulk.flag(r.get("neutral_site")), "periods": bulk.num(r["status_period"], 12),
                         "scores": {h: bulk.num(r["home_score"]), a: bulk.num(r["away_score"])}})
    if bulk.reqs != 9 or {g["id"] for g in gaps} != SCHOOL_IDS or len(gaps) != 2:
        raise ValueError("REQUEST_OR_RECOVERY_SCOPE")
    for c in coverage:
        if c["games"] < .94*c["eligibleScheduleGames"] or c["teams"] < 350 or c["games"] < (5000 if c["season"] == 2026 else 1500):
            raise ValueError("CURRENT_COVERAGE_GATE")
    if not 0 <= (cutoff-dt.date.fromisoformat(coverage[-1]["lastDate"])).days <= 10:
        raise ValueError("SOURCE_STALE_OR_FUTURE")
    if len({g["id"] for g in games}) != len(games) or len({(r["gameId"], r["playerKey"]) for r in rows}) != len(rows):
        raise ValueError("DUPLICATE_IDENTITIES")
    oldgames = [g for g in games if g["date"] < pin["cutoff"] and g["id"] not in SCHOOL_IDS]
    oldids = {g["id"] for g in oldgames}
    oldrows = [r for r in rows if r["gameId"] in oldids]
    oldevidence = [e for e in evidence if e[0] in oldids]
    # Old report and asset metadata are the immutable envelope. The new source
    # must reproduce every normalized row, game and team evidence byte-for-byte.
    original = encode(snapshot(pin["cutoff"], pin["assets"], pin["coverage"], oldrows, oldgames, oldevidence))
    sha = hashlib.sha256(original).hexdigest()
    print("NCAAB_REFRESH_PRIOR_COMPARISON",json.dumps({"games":len(oldgames),"rows":len(oldrows),
          "expectedGames":sum(c["games"] for c in pin["coverage"]),"expectedRows":sum(c["rows"] for c in pin["coverage"]),
          "normalizedSha256":sha,"exact":sha==pin["normalizedSha256"]}),flush=True)
    if sha != pin["normalizedSha256"]:
        raise ValueError("PREVIOUS_NORMALIZED_ARCHIVE_CHANGED")
    pathlib.Path(previous_file).write_bytes(original)
    current = encode(snapshot(cutoff.isoformat(), assets, coverage, rows, games, evidence))
    pathlib.Path(current_file).write_bytes(current)
    pathlib.Path(gaps_file).write_bytes(encode(gaps))
    print("NCAAB_REFRESH_SOURCE_PASS",json.dumps({"assets":assets,"cutoff":cutoff.isoformat(),
          "coverage":coverage,"rows":len(rows),"games":len(games),"normalizedSha256":hashlib.sha256(current).hexdigest(),
          "priorSnapshotExact":True,"requests":bulk.reqs,"paidRequests":0}),flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:4])
