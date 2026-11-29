"""Descriptive workload comparison; no causal or live projection adjustment."""
import math
import re
from statistics import mean, stdev
from collections import Counter

METRICS = {"snaps": (0, 200), "snap_share": (0, 1.001),
           "targets": (0, 100), "carries": (0, 100)}
MIN_GROUP = 5

def compare(rows, player_id, teammate_id, team, metric, cutoff):
    """Rows must contain explicitly verified, completed player-game observations.
    Absence requires explicit verified pregame inactive evidence, not missing snaps.
    cutoff is an exclusive (season, week) boundary.
    """
    if metric not in METRICS or player_id == teammate_id:
        raise ValueError("Invalid comparison")
    if not all(re.fullmatch(r"[0-9]{2}-[0-9]{7}", x or "") for x in (player_id, teammate_id)):
        raise ValueError("Invalid GSIS identity")
    lo, hi = METRICS[metric]
    groups = {"present": [], "inactive": []}
    exclusions = Counter()
    selected = [r for r in rows if r.get("player_id")==player_id and
                r.get("teammate_id")==teammate_id and r.get("team")==team]
    def key(r):
        return (r.get("season"), r.get("week"))
    keys = Counter(key(r) for r in selected)
    for r in selected:
        period = key(r)
        if any(type(x) is not int for x in period) or not 1 <= period[1] <= 22 or period >= cutoff:
            exclusions["invalid_or_future_period"] += 1
            continue
        if keys[period] != 1:
            exclusions["duplicate_game"] += 1
            continue
        if r.get("participation_verified") is not True or r.get("completed") is not True:
            exclusions["unverified_game"] += 1
            continue
        status = r.get("teammate_status")
        if status not in groups or r.get("status_evidence_verified") is not True:
            exclusions["unverified_teammate_status"] += 1
            continue
        value = r.get(metric)
        if type(value) not in (int, float) or not math.isfinite(value) or not lo <= value <= hi:
            exclusions["missing_or_invalid_metric"] += 1
            continue
        groups[status].append(value)
    counts = {k:len(v) for k,v in groups.items()}
    adequate = all(n >= MIN_GROUP for n in counts.values())
    result = {"metric":metric,"counts":counts,"excluded":dict(exclusions),
              "means":{k:mean(v) if v else None for k,v in groups.items()},
              "difference":None,"standard_error":None,
              "status":"insufficient_sample","causal_claim":False,"projection_enabled":False}
    if adequate:
        a,b=groups["present"],groups["inactive"]
        result.update(status="descriptive_only",difference=mean(b)-mean(a),
                      standard_error=math.sqrt(stdev(a)**2/len(a)+stdev(b)**2/len(b)))
    return result
