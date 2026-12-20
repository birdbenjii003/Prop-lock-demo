#!/usr/bin/env python3
"""Bounded free NFL calendar reconciliation and immutable completed-week evidence."""
import argparse
import collections
import csv
import datetime as dt
import importlib.util
import io
import json
from pathlib import Path
import urllib.request
from zoneinfo import ZoneInfo

spec = importlib.util.spec_from_file_location("schedule", Path(__file__).with_name("collect-nfl-schedule.py"))
schedule = importlib.util.module_from_spec(spec)
spec.loader.exec_module(schedule)
CAL_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv"
MAX_CSV = 5_000_000
TEAMS = set("ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH".split())
ALIASES = {"LA": "LAR", "WAS": "WSH"}
UTC = dt.timezone.utc

def fetch_bytes(url, limit):
    request = urllib.request.Request(url, headers={"User-Agent": "PropLockResearchSnapshot/1.0", "Accept": "*/*"})
    with urllib.request.urlopen(request, timeout=20) as response:
        if response.status != 200:
            raise ValueError("Provider HTTP failure")
        blob = response.read(limit + 1)
    if len(blob) > limit:
        raise ValueError("Provider response exceeds limit")
    return blob

def parse_time(value):
    if not isinstance(value, str):
        raise ValueError("Timestamp missing")
    parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("Timestamp timezone missing")
    return parsed.astimezone(UTC)

def iso(value):
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")

def calendar(csv_text, season, fetched_at):
    if not 2021 <= season <= 2100:
        raise ValueError("Unsupported season")
    games, ids = [], set()
    per_team, per_week = collections.Counter(), set()
    for row in csv.DictReader(io.StringIO(csv_text)):
        if row.get("season") != str(season) or row.get("game_type") != "REG":
            continue
        week = int(row["week"])
        game_id = row["espn"]
        home, away = (ALIASES.get(row[k], row[k]) for k in ("home_team", "away_team"))
        if not 1 <= week <= 18 or not game_id.isascii() or not game_id.isdigit() or game_id in ids or home == away or not {home, away} <= TEAMS:
            raise ValueError("Invalid calendar game identity")
        if (week, home) in per_week or (week, away) in per_week:
            raise ValueError("Duplicate team-week")
        ids.add(game_id)
        per_week.update(((week, home), (week, away)))
        per_team.update((home, away))
        kickoff = None
        if row.get("gametime"):
            kickoff = iso(dt.datetime.fromisoformat(row["gameday"] + "T" + row["gametime"]).replace(tzinfo=ZoneInfo("America/New_York")))
        game = {"id": game_id, "week": week, "home": home, "away": away, "kickoff": kickoff}
        for field, column in (("stadiumId", "stadium_id"), ("stadiumName", "stadium"), ("roof", "roof")):
            value = row.get(column)
            if value and len(value) <= 150:
                game[field] = value
        games.append(game)
    if len(games) != 272 or set(per_team) != TEAMS or any(n != 17 for n in per_team.values()) or {g["week"] for g in games} != set(range(1, 19)):
        raise ValueError("Incomplete 17-game regular-season calendar")
    return {"schemaVersion": 1, "source": "nflverse/nfldata", "verification": "unverified", "season": season, "fetchedAt": fetched_at, "games": sorted(games, key=lambda g: (g["week"], g["id"]))}

def match_rows(snapshot, manifest):
    expected = {g["id"]: g for g in manifest["games"]}
    if snapshot.get("schemaVersion") != 1 or snapshot.get("sport") != "NFL" or snapshot.get("source") != "ESPN" or snapshot.get("type") != "schedule" or snapshot.get("verification") != "unverified" or snapshot.get("scope") not in ("provider_default_scoreboard", "provider_explicit_week_scoreboard") or snapshot.get("count") != len(snapshot.get("events", [])) or not snapshot["events"]:
        raise ValueError("Invalid ESPN snapshot")
    found = []
    seen = set()
    for event in snapshot["events"]:
        g = expected.get(event["id"])
        sides = {t["homeAway"]: t["abbreviation"] for t in event["teams"]}
        if not g or event["id"] in seen or sides != {"home": g["home"], "away": g["away"]} or not g["kickoff"] or parse_time(g["kickoff"]) != parse_time(event["kickoff"]):
            raise ValueError("ESPN/nflverse identity or kickoff conflict")
        for key, value in (("season", manifest["season"]), ("seasonType", 2), ("week", g["week"])):
            if key in event and event[key] != value:
                raise ValueError("ESPN/nflverse calendar conflict")
        found.append(dict(event, season=manifest["season"], seasonType=2, week=g["week"]))
        seen.add(event["id"])
    return found

def completed_week(snapshot, manifest, week):
    events = match_rows(snapshot, manifest)
    expected = {g["id"] for g in manifest["games"] if g["week"] == week}
    if not expected or {e["id"] for e in events} != expected or any(e["week"] != week or e.get("state") != "post" or e.get("completed") is not True or e.get("statusName") not in ("STATUS_FINAL", "STATUS_FINAL_OVERTIME") or parse_time(e["kickoff"]) >= parse_time(snapshot["fetchedAt"]) for e in events):
        raise ValueError("Completed week is incomplete or nonfinal")
    return dict(snapshot, events=events, count=len(events))

def previous_endpoint(season, week):
    return f"https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates={season}&seasontype=2&week={week}&limit=100"

def retain(archive, snapshot, manifest, week):
    key = f"{manifest['season']}-{week:02d}"
    result = completed_week(snapshot, manifest, week)
    if archive.get("schemaVersion") != 1 or not isinstance(archive.get("weeks"), dict):
        raise ValueError("Invalid retained archive")
    if key in archive["weeks"]:
        # Keep the first observed final snapshot, but reject changed identities.
        completed_week(archive["weeks"][key], manifest, week)
        return archive
    return {"schemaVersion": 1, "weeks": {**archive["weeks"], key: result}}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--schedule", default="data/live/nfl_schedule.json")
    parser.add_argument("--calendar", default="data/live/nfl_week_calendar.json")
    parser.add_argument("--archive", default="data/live/nfl_completed_weeks.json")
    args = parser.parse_args()
    current = json.loads(Path(args.schedule).read_text())
    now = dt.datetime.now(UTC).replace(microsecond=0)
    fetched = parse_time(current["fetchedAt"])
    if not dt.timedelta(0) <= now - fetched <= dt.timedelta(hours=6):
        raise ValueError("Current ESPN snapshot stale or future")
    # Calendar year alone fails at season rollover. Try the earlier year only
    # in Jan/Feb, using exact event IDs rather than date-inferred week numbers.
    blob = fetch_bytes(CAL_URL, MAX_CSV).decode("utf-8")
    candidates = [now.year - 1, now.year] if now.month <= 2 else [now.year]
    matched = []
    for season in candidates:
        try:
            manifest = calendar(blob, season, iso(dt.datetime.now(UTC).replace(microsecond=0)))
            events = match_rows(current, manifest)
            matched.append((manifest, events))
        except ValueError:
            continue
    if len(matched) != 1:
        raise ValueError("Unique exact regular-season calendar match unavailable")
    manifest, events = matched[0]
    weeks = {e["week"] for e in events}
    if len(weeks) != 1:
        raise ValueError("Current scoreboard spans multiple weeks")
    week = next(iter(weeks))
    expected = {g["id"] for g in manifest["games"] if g["week"] == week}
    if {e["id"] for e in events} != expected:
        raise ValueError("Current scoreboard is incomplete")
    archive_path = Path(args.archive)
    archive = json.loads(archive_path.read_text()) if archive_path.exists() else {"schemaVersion": 1, "weeks": {}}
    if week > 1:
        previous = week - 1
        key = f"{manifest['season']}-{previous:02d}"
        if key in archive["weeks"]:
            completed_week(archive["weeks"][key], manifest, previous)
        else:
            raw = schedule.read_json_bytes(fetch_bytes(previous_endpoint(manifest["season"], previous), schedule.MAX_BYTES))
            captured = dt.datetime.now(UTC).replace(microsecond=0)
            prior = schedule.convert(raw, captured)
            prior["scope"] = "provider_explicit_week_scoreboard"
            archive = retain(archive, prior, manifest, previous)
    # Current week may already be final while ESPN still shows it.
    if all(e.get("state") == "post" and e.get("completed") is True and e.get("statusName") in ("STATUS_FINAL", "STATUS_FINAL_OVERTIME") for e in events):
        archive = retain(archive, current, manifest, week)
    schedule.save_atomic(Path(args.calendar), manifest)
    schedule.save_atomic(archive_path, archive)
    print(f"NFL_WEEK_EVIDENCE_PASS season={manifest['season']} week={week} expectedGames={len(expected)} retainedWeeks={len(archive['weeks'])}")
    if week > 1:
        prior = archive["weeks"][f"{manifest['season']}-{week-1:02d}"]
        print(f"NFL_COMPLETED_WEEK_PASS week={week-1} games={prior['count']} byes={32-2*prior['count']}")

if __name__ == "__main__":
    main()
