"""Audit existing ESPN roster inputs; never infer historical week or player freshness."""
import datetime as dt
import importlib.util
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def load_module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def collect(now):
    index = load_module("roster_index", "build-nfl-roster-index.py")
    plan = load_module("roster_plan", "nfl-roster-plan.py")
    manifest = plan.full_manifest()
    if len(manifest) != 32:
        raise ValueError("Expected 32 roster teams")
    folder = ROOT / "data" / "live"
    report = index.index_snapshots(folder, now, manifest)
    counts = Counter()
    rows = []
    conflicts = {str(x["espnId"]) for x in report["identityConflicts"]}
    for item in report["teams"]:
        if item["state"] != "CURRENT":
            counts[item["state"]] += 1
            continue
        team = item["team"]
        record = index.read_roster(folder / manifest[team], team, now)
        if record["freshness"] != "CURRENT":
            continue
        for espn_id, name in record["athletes"]:
            if espn_id in conflicts:
                counts["conflicted_ids"] += 1
                continue
            rows.append({"espn_id": espn_id, "full_name": name, "team": team,
                         "fetched_at": record["fetchedAt"]})
    return {"coverage": report["coverage"], "excluded": dict(counts),
            "candidate_roster_rows": len(rows), "rows": rows,
            "week_verified": False, "projection_enabled": False}

if __name__ == "__main__":
    result = collect(dt.datetime.now(dt.timezone.utc))
    result.pop("rows")
    print(json.dumps(result, indent=2))
    if not result["candidate_roster_rows"]:
        raise SystemExit(1)
