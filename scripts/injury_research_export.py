"""Public historical research contract. Never a live injury feed or forecast input."""
from math import isfinite
import re

METRICS={"targets":100,"carries":100,"snaps":200,"snap_share":1,"observed_targets_share":1,"observed_carries_share":1}
LABELS={"directionally_consistent_descriptive","stable_raw_context_insufficient","single_game_sensitive","context_disagreement","no_observed_difference"}

def build_export(report):
    if report.get("retrospective_only") is not True or any(report.get(k) is not False for k in ("projection_enabled","causal_claim","final_inactive_verified","pregame_timestamp_verified")):
        raise ValueError("Unexpected research safety flags")
    season=report.get("season")
    if season not in ("2023","2024","2025"):
        raise ValueError("Invalid historical season")
    rows=[]
    seen=set()
    for r in report["comparisons"]:
        metric=r["metric"]
        if metric not in METRICS or not all(re.fullmatch(r"[0-9]{2}-[0-9]{7}",r[k]) for k in ("player_id","teammate_id")) or r["player_id"]==r["teammate_id"] or not re.fullmatch(r"[A-Z]{2,3}",r["team"]):
            raise ValueError("Invalid identity or metric")
        key=(r["team"],r["player_id"],r["teammate_id"],metric)
        if key in seen:
            raise ValueError("Duplicate research key")
        seen.add(key)
        if any(type(r[k]) is not int or not 5<=r[k]<=18 for k in ("present_n","absence_candidate_n")):
            raise ValueError("Invalid sample size")
        if r["present_n"]+r["absence_candidate_n"]>18:
            raise ValueError("Overlapping or excessive sample")
        for k in ("present_mean","absence_candidate_mean","difference","descriptive_standard_error"):
            if type(r[k]) not in (int,float) or not isfinite(r[k]):
                raise ValueError("Invalid measurement")
        if not all(0<=r[k]<=METRICS[metric] for k in ("present_mean","absence_candidate_mean")) or r["descriptive_standard_error"]<0 or abs(r["difference"]-(r["absence_candidate_mean"]-r["present_mean"]))>1e-8:
            raise ValueError("Inconsistent measurement")
        rel=r["reliability"]
        ctx=r["matchup_context"]
        if rel["status"] not in LABELS or rel.get("projection_enabled") is not False or ctx.get("projection_enabled") is not False:
            raise ValueError("Invalid evidence classification")
        if type(ctx["matched_n"]) is not int or not 0<=ctx["matched_n"]<=min(r["present_n"],r["absence_candidate_n"]):
            raise ValueError("Invalid matched sample")
        if ctx["status"]=="descriptive_context_matched":
            if ctx["matched_n"]<5 or type(ctx["difference"]) not in (int,float) or not isfinite(ctx["difference"]) or abs(ctx["difference"])>METRICS[metric]:
                raise ValueError("Invalid matched difference")
        elif ctx["status"]!="insufficient_context_matches" or ctx["difference"] is not None or ctx["matched_n"]>=5:
            raise ValueError("Invalid unmatched context")
        rows.append({**{k:r[k] for k in ("team","player_id","teammate_id","metric","position","present_n","absence_candidate_n","present_mean","absence_candidate_mean","difference","descriptive_standard_error")},
                     "reliability":rel["status"],"matched_n":ctx["matched_n"],"matched_difference":ctx["difference"]})
    return {"schema_version":1,"season":season,"research_only":True,"projection_enabled":False,
            "final_inactive_verified":False,"pregame_timestamp_verified":False,"causal_claim":False,
            "share_denominator":"observed_valid_player_rows_not_verified_team_totals","comparisons":rows}
