#!/usr/bin/env python3
"""Read-only publication watcher. Never downloads game data or promotes a snapshot."""
import argparse
import collections
import datetime
import json
import os
import pathlib
import re
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "data/source-refresh-watch-v1.json"
MAX_REQUESTS = 13
MAX_RESPONSE = 4_000_000
REPOS = {"nflverse/nflverse-data", "sportsdataverse/sportsdataverse-data"}
SPORTS = {"NFL": 2, "NBA": 2, "NHL": 3, "NCAAF": 3, "NCAAB": 3}
HEX = re.compile(r"[0-9a-f]{64}")
SLUG = re.compile(r"[a-zA-Z0-9_.-]+")


class StopRequests(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def valid_size(v):
    return type(v) is int and 0 < v <= 250_000_000


def validate_manifest(m):
    if m.get("schemaVersion") != 1 or set(m.get("seasonal", {})) != {"MLB"}:
        raise ValueError("INVALID_MANIFEST")
    targets = m["targets"]
    if collections.Counter(a["sport"] for a in targets) != SPORTS:
        raise ValueError("TARGET_COVERAGE_MISMATCH")
    keys = set()
    for a in targets:
        if (a["repo"] not in REPOS or not SLUG.fullmatch(a["tag"])
                or not SLUG.fullmatch(a["name"]) or not a["name"].endswith(".csv")):
            raise ValueError("INVALID_TARGET")
        key = (a["repo"], a["tag"], a["name"])
        if key in keys:
            raise ValueError("DUPLICATE_TARGET")
        keys.add(key)
        if a["sha256"] is None and a["size"] is None and a["sport"] == "NBA":
            continue
        if not isinstance(a["sha256"], str) or not HEX.fullmatch(a["sha256"]) or not valid_size(a["size"]):
            raise ValueError("INVALID_PIN")
    if len({(a["repo"], a["tag"]) for a in targets}) > MAX_REQUESTS:
        raise ValueError("REQUEST_BUDGET")
    return targets


def fetch_metadata(repo, tag):
    url = f"https://api.github.com/repos/{repo}/releases/tags/{tag}"
    req = urllib.request.Request(url, headers={"User-Agent": "PropLock source watch/1.0",
                                             "Accept": "application/vnd.github+json"})
    if os.environ.get("GITHUB_TOKEN"):
        req.add_unredirected_header("Authorization", "Bearer " + os.environ["GITHUB_TOKEN"])
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=20) as res:
            raw = res.read(MAX_RESPONSE + 1)
    except urllib.error.HTTPError as e:
        if e.code in (403, 429):
            raise StopRequests(f"HTTP_{e.code}") from None
        raise ValueError(f"HTTP_{e.code}") from None
    if len(raw) > MAX_RESPONSE:
        raise ValueError("RESPONSE_SIZE_LIMIT")
    return json.loads(raw)


def inspect(a, release):
    if not isinstance(release, dict) or release.get("tag_name") != a["tag"] or release.get("draft") is not False:
        raise ValueError("RELEASE_IDENTITY_MISMATCH")
    assets = release.get("assets")
    if not isinstance(assets, list):
        raise ValueError("ASSET_LIST_INVALID")
    matches = [v for v in assets if isinstance(v, dict) and v.get("name") == a["name"]]
    if len(matches) != 1:
        raise ValueError("ASSET_NOT_UNIQUE")
    v = matches[0]
    url = f"https://github.com/{a['repo']}/releases/download/{a['tag']}/{a['name']}"
    digest = v.get("digest")
    if (v.get("browser_download_url") != url or v.get("state") != "uploaded"
            or not isinstance(digest, str) or not digest.startswith("sha256:")
            or not HEX.fullmatch(digest[7:]) or not valid_size(v.get("size"))):
        raise ValueError("ASSET_METADATA_UNVERIFIED")
    sha, size = digest[7:], v["size"]
    if a["sha256"] is None:
        state = "BASELINE_REQUIRED"
    elif sha == a["sha256"]:
        if size != a["size"]:
            raise ValueError("DIGEST_SIZE_CONFLICT")
        state = "PIN_UNCHANGED"
    else:
        state = "SOURCE_UPDATE_AVAILABLE"
    return {"state": state, "observedSha256": sha, "observedSize": size}


def monitor(m, fetch=fetch_metadata):
    targets = validate_manifest(m)
    responses = {}
    stopped = False
    calls = 0
    rows = []
    for a in targets:
        key = (a["repo"], a["tag"])
        if key not in responses:
            if stopped or calls >= MAX_REQUESTS:
                responses[key] = (None, "REQUESTS_STOPPED")
            else:
                calls += 1
                try:
                    responses[key] = (fetch(*key), None)
                except StopRequests as e:
                    stopped = True
                    responses[key] = (None, str(e))
                except (ValueError, OSError, TimeoutError) as e:
                    # Do not print upstream response bodies or credentials.
                    responses[key] = (None, "METADATA_FETCH_FAILED")
        release, error = responses[key]
        row = {k: a[k] for k in ("sport", "repo", "tag", "name")}
        if not error:
            try:
                row.update(inspect(a, release))
            except ValueError as e:
                error = str(e)
        if error:
            row.update(state="SOURCE_UNAVAILABLE", reason=error)
        rows.append(row)
    states = {}
    for sport in SPORTS:
        s = {r["state"] for r in rows if r["sport"] == sport}
        states[sport] = next(v for v in ("SOURCE_UNAVAILABLE", "BASELINE_REQUIRED",
                                       "SOURCE_UPDATE_AVAILABLE", "PIN_UNCHANGED") if v in s)
    states["MLB"] = "SEASONAL_ARCHIVE"
    return {"schemaVersion": 1, "checkedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "sports": states, "assets": rows, "requests": calls, "maxRequests": MAX_REQUESTS,
            "paidRequests": 0, "rawDownloads": 0, "promotionAllowed": False}


def candidate_routes(report):
    # Only these three source-specific validators have verified continuity gates.
    # No paid market fetch, NBA (continuity unresolved), NCAAF, or MLB route.
    return {sport.lower() + "_candidate": "true" if report["sports"].get(sport) == "SOURCE_UPDATE_AVAILABLE"
            else "false" for sport in ("NFL", "NHL", "NCAAB")}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--require-available", action="store_true")
    args = p.parse_args()
    report = monitor(json.loads(MANIFEST.read_text()))
    print("SOURCE_REFRESH_WATCH " + json.dumps(report, separators=(",", ":")))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
            for k, v in candidate_routes(report).items():
                out.write(f"{k}={v}\n")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as out:
            out.write("## Prop Lock source publication watch\n\n")
            out.write("| Sport | Publication status |\n|---|---|\n")
            for k, v in report["sports"].items():
                out.write(f"| {k} | {v} |\n")
            out.write(f"\nMetadata requests: {report['requests']}/{MAX_REQUESTS}; paid requests: 0; raw downloads: 0.\n")
            out.write("\nUnchanged publication does not prove the source is current. Changes require full validation; no automatic promotion.\n")
            out.write("\nAutomatic candidate routes: " + ", ".join(k for k,v in candidate_routes(report).items() if v == "true") + "\n")
            out.write("NBA changes need continuity review; NCAAF and MLB use separate review paths.\n")
    if args.require_available and "SOURCE_UNAVAILABLE" in report["sports"].values():
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
