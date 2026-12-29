#!/usr/bin/env python3
"""Prepare only the pinned NCAAB replacement input and two verified schedule gaps."""
import argparse, datetime as dt, hashlib, importlib.util, json, os, pathlib, stat
from pinned_release_assets import fetch_exact,preflight
ROOT = pathlib.Path(__file__).resolve().parents[1]
PIN = ROOT / "data/ncaab/current-private-20261229-candidate.json"
SCHOOL = ROOT / "data/ncaab/two-game-school-team-recovery-v1.json"
spec = importlib.util.spec_from_file_location("bulk", ROOT / "scripts/collect-ncaab-private-bulk.py")
bulk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bulk)

def check_private(directory):
    directory = directory.absolute()
    if directory.is_symlink() or directory.resolve().is_relative_to(ROOT.resolve()):
        raise ValueError("PRIVATE_DIRECTORY_OUTSIDE_REPO_REQUIRED")
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not directory.is_dir() or stat.S_IMODE(directory.stat().st_mode) & 0o077:
        raise ValueError("PRIVATE_DIRECTORY_PERMISSIONS_REQUIRED")
    return directory

def read_raw(directory, pin):
    raw = {2026: {}, 2027: {}}
    for season in raw:
        for kind, prefix in bulk.PREFIX.items():
            name = f"{prefix}_{season}.csv"
            expected = pin["assets"][name]
            with (directory / name).open("rb") as f:
                b = f.read(expected["size"] + 1)
            if len(b) != expected["size"] or hashlib.sha256(b).hexdigest() != expected["sha256"]:
                raise ValueError("RAW_PIN_MISMATCH:" + name)
            raw[season][kind] = b
    return raw, pin["assets"]

def build(raw, manifest, pin, school):
    if manifest != pin["assets"]:
        raise ValueError("REPLACEMENT_ASSET_PIN_CHANGED")
    rows, games, evidence, coverage, gaps = [], [], [], [], []
    needed = {p["game"]["id"]: p["game"] for p in school["cases"]}
    for year, data in raw.items():
        rr, gg, ee, cc = bulk.normalize(data, year, dt.date.fromisoformat(pin["cutoff"]))
        rows.extend(rr); games.extend(gg); evidence.extend(ee); coverage.append(cc)
        for r in bulk.table(data["schedule"], "schedule"):
            gid = bulk.ident(r["game_id"])
            if gid not in needed:
                continue
            if r["status_type_name"] != "STATUS_FINAL" or bulk.flag(r["status_type_completed"]) is not True:
                raise ValueError("SCHOOL_GAME_NOT_FINAL")
            t = bulk.tip(r)
            h, a = bulk.ident(r["home_id"]), bulk.ident(r["away_id"])
            g = {"id": gid, "date": t.astimezone(bulk.EAST).date().isoformat(),
                 "start": t.isoformat(timespec="milliseconds").replace("+00:00","Z"),
                 "home": h, "away": a, "status": "FINAL",
                 "neutralSite": bulk.flag(r.get("neutral_site")),
                 "periods": bulk.num(r["status_period"], 12),
                 "scores": {h: bulk.num(r["home_score"]), a: bulk.num(r["away_score"])}}
            if g != needed[gid]:
                raise ValueError("SCHOOL_SCHEDULE_PIN_CHANGED:" + gid)
            gaps.append(g)
    if coverage != pin["coverage"] or len(rows) != pin["rows"] or len(games) != pin["games"]:
        raise ValueError("REPLACEMENT_COVERAGE_CHANGED")
    if len(gaps) != len(needed) or {g["id"] for g in gaps} != set(needed):
        raise ValueError("SCHOOL_GAP_SCOPE_CHANGED")
    archive = {"schemaVersion":1,"source":pin["source"],
               "attribution":"Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; upstream ESPN terms separately apply. Private research only.",
               "cutoff":pin["cutoff"],"assets":manifest,"coverage":coverage,
               "rows":rows,"games":games,"teamEvidence":evidence}
    encoded = json.dumps(archive, separators=(",",":"), ensure_ascii=False).encode("utf-8")
    if hashlib.sha256(encoded).hexdigest() != pin["normalizedSha256"]:
        raise ValueError("REPLACEMENT_NORMALIZED_PIN_CHANGED")
    return encoded, json.dumps(gaps, separators=(",",":")).encode("utf-8")

def preserve(directory, name, data):
    f = directory / name
    if f.is_symlink():
        raise ValueError("PRIVATE_FILE_SYMLINK")
    if f.exists():
        if not f.is_file() or stat.S_IMODE(f.stat().st_mode) & 0o077 or f.read_bytes() != data:
            raise ValueError("EXISTING_PRIVATE_FILE_DIFFERS:" + name)
        return
    with f.open("xb") as out:
        os.fchmod(out.fileno(), 0o600)
        out.write(data)
        out.flush()
        os.fsync(out.fileno())

def main():
    p = argparse.ArgumentParser()
    options = p.add_mutually_exclusive_group(required=True)
    options.add_argument("--fetch-public", action="store_true")
    options.add_argument("--metadata-only", action="store_true")
    options.add_argument("--raw-dir", type=pathlib.Path)
    p.add_argument("--out-dir", type=pathlib.Path)
    a = p.parse_args()
    pin = json.loads(PIN.read_text())
    if a.metadata_only:
        if a.out_dir:raise ValueError("METADATA_ONLY_OUTPUT_CONFLICT")
        preflight(bulk.SOURCE, bulk.TAGS, bulk.PREFIX, pin["assets"], bulk.get)
        print("NCAAB_PINNED_REPLACEMENT_METADATA",json.dumps({"status":"EXACT_RELEASE_METADATA_AVAILABLE","requests":bulk.reqs,"paidRequests":0,"archiveRetained":False}));return
    if not a.out_dir:raise ValueError("PRIVATE_DIRECTORY_REQUIRED")
    out = check_private(a.out_dir)
    school = json.loads(SCHOOL.read_text())
    raw, manifest = fetch_exact(bulk.SOURCE, bulk.TAGS, bulk.PREFIX, pin["assets"], bulk.get) if a.fetch_public else read_raw(a.raw_dir, pin)
    archive, gaps = build(raw, manifest, pin, school)
    preserve(out, "ncaab-bulk.json", archive)
    preserve(out, "ncaab-gap-schedule.json", gaps)
    print("NCAAB_PINNED_REPLACEMENT_INPUT", json.dumps({"status":"EXACT_CANDIDATE_BYTES",
          "normalizedSha256":pin["normalizedSha256"], "games":pin["games"], "rows":pin["rows"],
          "gapGames":len(school["cases"]), "requests":bulk.reqs, "paidRequests":0,
          "promotionAllowed":False}))

if __name__ == "__main__":
    main()
