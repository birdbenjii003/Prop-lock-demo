#!/usr/bin/env python3
"""Bounded Open-Meteo kickoff forecasts; no market or projection changes."""
import argparse
import datetime as dt
import importlib.util
import json
import math
from pathlib import Path
import urllib.request
import urllib.parse

spec = importlib.util.spec_from_file_location("week", Path(__file__).with_name("collect-nfl-week-evidence.py"))
week = importlib.util.module_from_spec(spec)
spec.loader.exec_module(week)
REGISTRY = json.loads(Path(__file__).with_name("nfl-weather-venues.json").read_text())
UTC = dt.timezone.utc
SOURCE = "Open-Meteo"

def classify(event, game):
    venue = event.get("venue", {})
    name = game.get("stadiumName")
    entry = REGISTRY.get(name)
    if not entry or not game.get("stadiumId") or venue.get("name") not in entry["names"]:
        return "VENUE_UNRESOLVED", None
    kind = entry["kind"]
    roof = game.get("roof")
    if kind == "OUTDOOR" and (venue.get("indoor") is True or roof not in (None, "outdoors")):
        return "VENUE_CONFLICT", None
    if kind == "FIXED_INDOOR" and (venue.get("indoor") is False or roof == "outdoors"):
        return "VENUE_CONFLICT", None
    return kind, entry

def number(v, lo, hi):
    return type(v) in (float, int) and math.isfinite(v) and lo <= v <= hi

def forecast(payload, entry, kickoff, now):
    if not isinstance(payload, dict) or payload.get("utc_offset_seconds") != 0:
        return None
    if not number(payload.get("latitude"), entry["lat"]-.25, entry["lat"]+.25) or not number(payload.get("longitude"), entry["lon"]-.25, entry["lon"]+.25):
        return None
    units, hours = payload.get("hourly_units", {}), payload.get("hourly", {})
    fields = {"temperature_2m": ("°F",-100,150), "wind_speed_10m": ("mp/h",0,200), "precipitation_probability": ("%",0,100)}
    if units.get("time") != "unixtime" or any(units.get(k) != v[0] for k,v in fields.items()):
        return None
    times = hours.get("time")
    if not isinstance(times,list) or not times or len(times)>96 or any(type(t) is not int for t in times) or len(set(times))!=len(times):
        return None
    if any(not isinstance(hours.get(k),list) or len(hours[k])!=len(times) for k in fields):
        return None
    at = kickoff.timestamp()
    i = min(range(len(times)),key=lambda i:abs(times[i]-at))
    if abs(times[i]-at)>3600 or times[i] < now.timestamp()-3600:
        return None
    if any(not number(hours[k][i],v[1],v[2]) for k,v in fields.items()):
        return None
    return {"forecastAt":week.iso(dt.datetime.fromtimestamp(times[i],UTC)), "temperatureF":hours["temperature_2m"][i],"windMph":hours["wind_speed_10m"][i],"precipitationProbability":hours["precipitation_probability"][i]}

def collect(schedule, calendar, now, fetch):
    if not dt.timedelta(0)<=now-week.parse_time(schedule["fetchedAt"])<=dt.timedelta(hours=6) or not dt.timedelta(0)<=now-week.parse_time(calendar["fetchedAt"])<=dt.timedelta(days=7):
        raise ValueError("Schedule/calendar stale or future")
    events=week.match_rows(schedule,calendar)
    games={g["id"]:g for g in calendar["games"]}
    rows=[]; targets={}
    for e in events:
        kickoff=week.parse_time(e["kickoff"])
        if e["state"]!="pre" or e.get("completed") is True or not now<kickoff<=now+dt.timedelta(days=2):
            continue
        g=games[e["id"]]
        kind, entry=classify(e,g)
        row={"eventId":e["id"],"kickoff":e["kickoff"],"teams":e["teams"],"venue":e.get("venue"),"stadiumId":g.get("stadiumId"),"stadiumName":g.get("stadiumName"),"status":kind}
        rows.append(row)
        if kind=="OUTDOOR":
            targets.setdefault(g["stadiumName"],entry)
    if len(targets)>16:
        raise ValueError("Too many forecast locations")
    if targets:
        entries=list(targets.values())
        body=fetch(entries)
        payloads=body if isinstance(body,list) else [body]
        if len(payloads)!=len(entries):
            raise ValueError("Forecast location count mismatch")
        for row in rows:
            if row["status"]!="OUTDOOR":
                continue
            entry=targets[row["stadiumName"]]
            matches=[x for x in payloads if isinstance(x,dict) and number(x.get("latitude"),entry["lat"]-.25,entry["lat"]+.25) and number(x.get("longitude"),entry["lon"]-.25,entry["lon"]+.25)]
            f=forecast(matches[0],entry,week.parse_time(row["kickoff"]),now) if len(matches)==1 else None
            row["status"]="FORECAST_AVAILABLE" if f else "FORECAST_UNAVAILABLE"
            if f: row["forecast"]=f
    return {"schemaVersion":1,"source":SOURCE,"verification":"unverified","fetchedAt":week.iso(now),"scheduleFetchedAt":schedule["fetchedAt"],"calendarFetchedAt":calendar["fetchedAt"],"rows":rows}

def fetch(entries):
    q={"latitude":",".join(str(e["lat"]) for e in entries),"longitude":",".join(str(e["lon"]) for e in entries),"hourly":"temperature_2m,wind_speed_10m,precipitation_probability","temperature_unit":"fahrenheit","wind_speed_unit":"mph","timezone":"UTC","timeformat":"unixtime","forecast_days":3}
    url="https://api.open-meteo.com/v1/forecast?"+urllib.parse.urlencode(q)
    return json.loads(week.fetch_bytes(url,2_000_000))

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--schedule",default="data/live/nfl_schedule.json")
    p.add_argument("--calendar",default="data/live/nfl_week_calendar.json")
    p.add_argument("--out",default="data/live/nfl_weather.json")
    a=p.parse_args()
    result=collect(json.loads(Path(a.schedule).read_text()),json.loads(Path(a.calendar).read_text()),dt.datetime.now(UTC).replace(microsecond=0),fetch)
    week.schedule.save_atomic(Path(a.out),result)
    from collections import Counter
    print("NFL_WEATHER_COLLECTED",json.dumps(Counter(r["status"] for r in result["rows"])))

if __name__=="__main__":
    main()
