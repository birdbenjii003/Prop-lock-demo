#!/usr/bin/env python3
"""Recover the previously approved NBA archive from retained bytes only; no network."""
import argparse, hashlib, json, os, pathlib, re, stat, sys, tempfile
import importlib.util

ROOT = pathlib.Path(__file__).resolve().parents[1]
PIN_PATH = ROOT / "data/nba/current-private-20261228-pin.json"
MAX = 50_000_000
SOURCE = "SPORTSDATAVERSE_ESPN_NBA_PRIVATE"

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def bounded_read(path, limit):
    with path.open("rb") as f:
        if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
            raise ValueError("NOT_A_REGULAR_FILE")
        raw = f.read(limit + 1)
    if not raw or len(raw) > limit:
        raise ValueError("ARCHIVE_SIZE_INVALID")
    return raw

def verify(raw, pin):
    if pin.get("source") != SOURCE or not re.fullmatch(r"[0-9a-f]{64}", pin.get("normalizedSha256", "")) or digest(raw) != pin["normalizedSha256"]:
        raise ValueError("APPROVED_NORMALIZED_DIGEST_MISMATCH")
    return raw

def reconstruct(raw_dir, pin, collector):
    manifest, coverage, all_rows = {}, [], []
    for season in (2026, 2027):
        parts, meta = {}, {}
        for kind, prefix in (("box", "player_box"), ("schedule", "nba_schedule")):
            name = f"{prefix}_{season}.csv"
            a = pin["assets"][name]
            raw = bounded_read(raw_dir / name, 30_000_000)
            if len(raw) != a["size"] or digest(raw) != a["sha256"]:
                raise ValueError("PINNED_RAW_ASSET_MISMATCH:" + name)
            parts[kind] = raw
            url = f"https://github.com/{collector.SOURCE}/releases/download/{collector.TAGS[kind]}/{name}"
            meta[kind] = {"url": url, "size": len(raw), "sha256": a["sha256"], "updatedAt": a["updatedAt"]}
        rows, report = collector.normalize(parts["box"], parts["schedule"], season)
        all_rows.extend(rows)
        coverage.append(report)
        manifest[str(season)] = meta
    if coverage != pin["coverage"] or len({(r["playerId"], r["gameId"]) for r in all_rows}) != len(all_rows):
        raise ValueError("PINNED_SOURCE_COVERAGE_MISMATCH")
    archive = {"schemaVersion": 1, "source": SOURCE, "attribution": collector.LICENSE,
               "policy": collector.POLICY, "assets": manifest, "coverage": coverage, "rows": all_rows}
    raw = json.dumps(archive, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode("utf8")
    return verify(raw, pin)

def reconstruct_refreshed(current, pin, collector):
    """A newer archive is only a source of rows, never a replacement approval.

    The exact prior serialized bytes must be recreated using its original
    cutoff, coverage and manifest. Changed historical rows fail closed.
    """
    if current.get("schemaVersion") != 1 or current.get("source") != SOURCE or not isinstance(current.get("rows"), list):
        raise ValueError("REFRESHED_ARCHIVE_SCHEMA_INVALID")
    rows, manifest = [], {}
    for report in pin["coverage"]:
        season = report["season"]
        start = f"{season-1}-10-01"
        end = report["lastDate"]
        selected = [r for r in current["rows"] if isinstance(r, dict) and isinstance(r.get("date"), str) and start <= r["date"] <= end]
        if len(selected) != report["rows"] or len({r["gameId"] for r in selected}) != report["gamesWithRows"]:
            raise ValueError("REFRESHED_PRIOR_COVERAGE_MISMATCH")
        rows.extend(selected)
        meta = {}
        for kind, prefix in (("box", "player_box"), ("schedule", "nba_schedule")):
            name = f"{prefix}_{season}.csv"
            a = pin["assets"][name]
            meta[kind] = {"url": f"https://github.com/{collector.SOURCE}/releases/download/{collector.TAGS[kind]}/{name}",
                          "size": a["size"], "sha256": a["sha256"], "updatedAt": a["updatedAt"]}
        manifest[str(season)] = meta
    if len({(r["playerId"], r["gameId"]) for r in rows}) != len(rows):
        raise ValueError("REFRESHED_PRIOR_DUPLICATE")
    archive = {"schemaVersion": 1, "source": SOURCE, "attribution": collector.LICENSE,
               "policy": collector.POLICY, "assets": manifest, "coverage": pin["coverage"], "rows": rows}
    raw = json.dumps(archive, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode("utf8")
    return verify(raw, pin)


def preserve(raw, out, pin, repo=ROOT):
    verify(raw, pin)
    dest = out.absolute()
    if dest.is_symlink() or dest.parent.resolve().is_relative_to(repo.resolve()):
        raise ValueError("PRIVATE_DESTINATION_REQUIRED_OUTSIDE_REPOSITORY")
    dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if stat.S_IMODE(dest.parent.stat().st_mode) & 0o077:
        raise ValueError("PRIVATE_DIRECTORY_PERMISSIONS_REQUIRED")
    if dest.exists():
        if stat.S_IMODE(dest.stat().st_mode) & 0o077:
            raise ValueError("PRIVATE_FILE_PERMISSIONS_REQUIRED")
        verify(bounded_read(dest, MAX), pin)
        return "APPROVED_ARCHIVE_ALREADY_PRESENT"
    fd, temp = tempfile.mkstemp(prefix=".nba-approved-", dir=dest.parent)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(raw)
            f.flush()
            os.fsync(f.fileno())
        os.link(temp, dest)  # atomic no-overwrite, even if another process created it
    finally:
        os.unlink(temp)
    return "APPROVED_ARCHIVE_RECOVERED"

def main():
    parser = argparse.ArgumentParser()
    p = parser.add_mutually_exclusive_group(required=True)
    p.add_argument("--prior", type=pathlib.Path, help="Exact retained normalized archive")
    p.add_argument("--refreshed", type=pathlib.Path, help="Newer normalized archive; recover only if exact prior normalized bytes can be proven")
    p.add_argument("--raw-dir", type=pathlib.Path, help="Directory containing all four exact pinned CSV files")
    parser.add_argument("--out", type=pathlib.Path, required=True)
    args = parser.parse_args()
    pin = json.loads(PIN_PATH.read_text())
    try:
        if args.prior:
            raw = verify(bounded_read(args.prior, MAX), pin)
        else:
            spec = importlib.util.spec_from_file_location("locked_collector", ROOT / "scripts/collect-nba-sdv-history.py")
            collector = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(collector)
            if args.refreshed:
                raw = reconstruct_refreshed(json.loads(bounded_read(args.refreshed, MAX)), pin, collector)
            else:
                raw = reconstruct(args.raw_dir, pin, collector)
        status = preserve(raw, args.out, pin)
        print("NBA_PRIVATE_RECOVERY", json.dumps({"status":status,"normalizedSha256":digest(raw),"networkRequests":0,"paidRequests":0,"promotionAllowed":False,"calibrationVerified":False}))
    except Exception as e:
        print("NBA_PRIVATE_RECOVERY", json.dumps({"status":"RECOVERY_BLOCKED","reason":str(e).split(":")[0] if isinstance(e, ValueError) else "PRIVATE_ARCHIVE_OR_PINNED_RAW_ASSETS_UNAVAILABLE","networkRequests":0,"paidRequests":0,"promotionAllowed":False,"calibrationVerified":False}))
        sys.exit(1)

if __name__ == "__main__":
    main()
