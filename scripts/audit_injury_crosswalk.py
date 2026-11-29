"""Read-only identity audit. Matching identities does not verify injury freshness."""
import re
import unicodedata
from collections import Counter, defaultdict

def name_key(value):
    return " ".join(unicodedata.normalize("NFKC", value or "").casefold().split())

def audit_crosswalk(injuries, crosswalk, rosters, season, week):
    by_gsis = defaultdict(list)
    by_espn = defaultdict(set)
    roster = defaultdict(list)
    for row in crosswalk:
        gsis, espn = str(row.get("gsis_id") or ""), str(row.get("espn_id") or "")
        if re.fullmatch(r"\d{2}-\d{7}", gsis) and re.fullmatch(r"[1-9]\d*", espn):
            by_gsis[gsis].append(espn)
            by_espn[espn].add(gsis)
    for row in rosters:
        if str(row.get("season")) == str(season) and str(row.get("week")) == str(week):
            roster[str(row.get("espn_id") or "")].append(row)
    counts = Counter()
    matches = []
    for row in injuries:
        gsis = str(row.get("gsis_id") or "")
        ids = set(by_gsis[gsis])
        if str(row.get("season")) != str(season) or str(row.get("week")) != str(week):
            status = "wrong_period"
        elif not ids:
            status = "unmapped"
        elif len(ids) != 1 or len(by_espn[next(iter(ids))]) != 1:
            status = "conflicting_crosswalk"
        else:
            espn = next(iter(ids))
            candidates = roster[espn]
            if len(candidates) != 1:
                status = "missing_or_ambiguous_roster"
            elif not row.get("team") or row["team"] != candidates[0].get("team"):
                status = "team_mismatch"
            elif not name_key(row.get("full_name")) or name_key(row.get("full_name")) != name_key(candidates[0].get("full_name")):
                status = "name_mismatch"
            else:
                status = "identity_matched"
                matches.append({"gsis_id": gsis, "espn_id": espn, "team": row["team"]})
        counts[status] += 1
    return {"counts": dict(counts), "matches": matches, "projection_enabled": False}
