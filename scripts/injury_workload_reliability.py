"""Descriptive stability only, not calibrated confidence or causal evidence."""
from statistics import mean
from math import isfinite

def direction(value):
    return 1 if value>1e-9 else -1 if value< -1e-9 else 0

def reliability(present, absent, context):
    if min(len(present),len(absent))<5 or not all(type(v) in (int,float) and isfinite(v) for v in present+absent):
        return {"status":"insufficient_or_invalid","projection_enabled":False}
    raw=mean(absent)-mean(present)
    changes=[mean(absent)-mean(present[:i]+present[i+1:]) for i in range(len(present))]
    changes += [mean(absent[:i]+absent[i+1:])-mean(present) for i in range(len(absent))]
    sign=direction(raw)
    stable=sign!=0 and all(direction(v)==sign for v in changes)
    matched=context.get("difference")
    if not sign:
        status="no_observed_difference"
    elif not stable:
        status="single_game_sensitive"
    elif context.get("status")!="descriptive_context_matched" or type(matched) not in (int,float) or not isfinite(matched):
        status="stable_raw_context_insufficient"
    elif direction(matched)!=sign:
        status="context_disagreement"
    else:
        status="directionally_consistent_descriptive"
    return {"status":status,"leave_one_out_min":min(changes),"leave_one_out_max":max(changes),
            "direction_stable":stable,"projection_enabled":False,"causal_claim":False}
