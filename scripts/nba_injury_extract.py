"""Candidate extraction only; no live availability publication."""
import re
import datetime as dt
from scripts.probe_nba_official_injury import inspect_layout

TEAM_NAMES = dict(zip(
"ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS".split(),
"Atlanta Hawks|Boston Celtics|Brooklyn Nets|Charlotte Hornets|Chicago Bulls|Cleveland Cavaliers|Dallas Mavericks|Denver Nuggets|Detroit Pistons|Golden State Warriors|Houston Rockets|Indiana Pacers|LA Clippers|Los Angeles Lakers|Memphis Grizzlies|Miami Heat|Milwaukee Bucks|Minnesota Timberwolves|New Orleans Pelicans|New York Knicks|Oklahoma City Thunder|Orlando Magic|Philadelphia 76ers|Phoenix Suns|Portland Trail Blazers|Sacramento Kings|San Antonio Spurs|Toronto Raptors|Utah Jazz|Washington Wizards".split("|")))
CODES = {v:k for k,v in TEAM_NAMES.items()}
HEAD = ("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason")
STATUSES = {"Out","Doubtful","Questionable","Probable","Available"}

def extract_layout(layout, filename, digest):
    audit = inspect_layout(layout, filename, digest)
    groups, keys = [], set()
    date = clock = matchup = current = None
    columns = None
    resolved = set()
    pending_matchups = set()
    for line_number, line in enumerate(layout.splitlines(), 1):
        if not line.strip() or re.match(r"^\s*(?:Injury Report:|Page \d+ of \d+)",line):
            continue
        if all(h in line for h in HEAD):
            columns = [line.index(h) for h in HEAD]
            if columns != sorted(set(columns)):
                raise ValueError("Invalid column order")
            continue
        if columns is None:
            raise ValueError("Missing column header")
        fields = [line[a:b].strip() for a,b in zip(columns,columns[1:]+[None])]
        d,t,m,team,player,status,reason = fields
        if line[:columns[0]].strip():
            raise ValueError("Unexpected leading text")
        # Wrapped reason cells may precede the vertically centered identity row.
        # Reasons are not used by this contract. Never discard submission markers.
        if reason and not any((d,t,m,team,player,status)) and reason not in {"NONE","NOT YET SUBMITTED"}:
            continue
        # Recognize explicit reason-only text that crosses the status boundary.
        # Never discard a standalone status or a submission marker.
        if status and not any((d,t,m,team,player)):
            tail = line[columns[5]:].strip()
            if re.fullmatch(r"(?:Injury/Illness\s*-|G League\s*-)(?:\s+.+)?", tail) and not re.search(r"\b(?:NOT YET SUBMITTED|NONE)\b", tail):
                continue
        if d:
            date = dt.datetime.strptime(d,"%m/%d/%Y").date().isoformat()
            clock = matchup = current = None
        if t:
            if not re.fullmatch(r"(?:0[1-9]|1[0-2]):[0-5]\d \(ET\)",t):
                raise ValueError("Invalid report clock")
            clock = t[:5]
            matchup = current = None
        if m:
            parts = m.split("@")
            if len(parts)!=2 or any(x not in TEAM_NAMES for x in parts) or parts[0]==parts[1]:
                raise ValueError("Invalid matchup")
            matchup = parts
            current = None
        if date and clock and matchup:
            pending_matchups.add((date,clock,*matchup))
        if team:
            code = CODES.get(team)
            if not date or not clock or not matchup or code not in matchup:
                flags = []
                if not date:
                    flags.append("MISSING_DATE")
                if not clock:
                    flags.append("MISSING_TIME")
                if not matchup:
                    flags.append("MISSING_MATCHUP")
                if code is None:
                    flags.append("UNKNOWN_TEAM_LABEL")
                elif matchup and code not in matchup:
                    flags.append("TEAM_NOT_IN_MATCHUP")
                # Do not log player names or injury reasons. Reveal team text
                # only if it is an exact known league team or its prefix.
                safe_team = team if any(n.startswith(team) for n in CODES) else "[unrecognized]"
                raise ValueError(
                    f"Unresolved team context\nLayout line: {line_number}\n"
                    f"Failure flags: {','.join(flags)}\n"
                    f"Team label: {safe_team}\nTeam length: {len(team)}\n"
                    f"Team code: {code}\nMatchup: {matchup}\n"
                    f"Date set: {bool(date)}\nTime set: {bool(clock)}\n"
                    f"Columns: {','.join(h for h,v in zip(HEAD,fields) if v)}\n"
                    f"Column starts: {columns}"
                )
            key = (date,clock,*matchup,code)
            if key in keys:
                raise ValueError("Duplicate team group")
            keys.add(key)
            current = dict(gameDate=date,clockET=clock,away=matchup[0],home=matchup[1],team=code,reportSubmitted=True,entries=[])
            groups.append(current)
        # A date/time/matchup heading may occupy a separate physical row.
        # Never permit an orphan player, status or reason to inherit a team.
        if not any((player,status,reason)) and any((d,t,m,team)):
            continue
        if not current:
            populated = ",".join(h for h,v in zip(HEAD,fields) if v)
            raise ValueError(f"Missing team context\nLayout line: {line_number}\nColumns: {populated}\nDate set: {bool(date)}\nTime set: {bool(clock)}\nMatchup set: {bool(matchup)}")
        if reason == "NOT YET SUBMITTED" or reason == "NONE":
            if player or status or current["entries"] or (current["gameDate"],current["clockET"],current["away"],current["home"],current["team"]) in resolved:
                raise ValueError("Invalid submission marker")
            current["reportSubmitted"] = reason == "NONE"
            resolved.add((current["gameDate"],current["clockET"],current["away"],current["home"],current["team"]))
        elif player or status:
            if (current["gameDate"],current["clockET"],current["away"],current["home"],current["team"]) in resolved and not current["entries"]:
                raise ValueError("Player after explicit submission marker")
            if not current["reportSubmitted"] or status not in STATUSES or player.count(",")!=1 or not all(x.strip() for x in player.split(",")):
                # Diagnostic only: disclose structure, not player names or medical reasons.
                flags = []
                if not current["reportSubmitted"]:
                    flags.append("TEAM_NOT_SUBMITTED")
                if status not in STATUSES:
                    flags.append("STATUS_EMPTY" if not status else "STATUS_UNRECOGNIZED")
                if player.count(",") != 1:
                    flags.append("NAME_COMMA_COUNT")
                if not all(x.strip() for x in player.split(",")):
                    flags.append("NAME_COMPONENT_EMPTY")
                populated = ",".join(h for h,v in zip(HEAD,fields) if v)
                raise ValueError(
                    f"Invalid player row\nLayout line: {line_number}\n"
                    f"Team: {current['team']}\n"
                    f"Matchup: {current['away']}@{current['home']}\n"
                    f"Failure flags: {','.join(flags)}\n"
                    f"Columns: {populated}\n"
                    f"Name length: {len(player)}\n"
                    f"Name commas: {player.count(',')}\n"
                    f"Status length: {len(status)}\n"
                    f"Column starts: {columns}\n"
                    f"Row length: {len(line)}"
                )
            if any(e["name"]==player for e in current["entries"]):
                raise ValueError("Duplicate player row")
            current["entries"].append(dict(name=player,status=status.upper()))
            resolved.add((current["gameDate"],current["clockET"],current["away"],current["home"],current["team"]))
        elif not reason or any((d,t,m,team)):
            raise ValueError("Unrecognized row")
        elif not current["entries"]:
            raise ValueError("Unattached reason continuation")
    if not groups:
        raise ValueError("No candidate groups")
    if keys != resolved:
        raise ValueError("Team heading without explicit report evidence")
    if pending_matchups != {k[:4] for k in keys}:
        raise ValueError("Matchup heading without team groups")
    for g in groups:
        other = g["home"] if g["team"]==g["away"] else g["away"]
        if (g["gameDate"],g["clockET"],g["away"],g["home"],other) not in keys:
            raise ValueError("Missing opposing team group")
    return dict(status="CANDIDATE_EXTRACTION",audit=audit,groups=groups,
                limitations=["Report clock lacks AM/PM; resolve against verified schedule.",
                             "Fixed-column layout must pass real document acceptance before use."])
