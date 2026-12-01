import csv, io, json, hashlib, pathlib, datetime, urllib.request, re, math
URL = "https://raw.githubusercontent.com/ismayc/nba-season-data/main/data/2025-26/box_scores.csv"
LIMIT = 12_000_000
ALIASES = {"GS":"GSW","NY":"NYK","NO":"NOP","SA":"SAS","UTAH":"UTA","WSH":"WAS","BKN":"BKN","BRK":"BKN","PHO":"PHX"}
FIELDS = {"points":"pts","rebounds":"trb","assists":"ast","threes":"fg3m","steals":"stl","blocks":"blk","turnovers":"tov"}
def parse_minutes(value):
    value = value.strip()
    if re.fullmatch(r"[0-9]+:[0-5][0-9]", value):
        minutes, seconds = map(int, value.split(":"))
        result = minutes + seconds / 60
    elif re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", value):
        result = float(value)
    else:
        raise ValueError("Unsupported minutes format: " + repr(value))
    if not math.isfinite(result) or not 0 <= result <= 100:
        raise ValueError("Minutes outside accepted bounds: " + repr(value))
    return result

def normalize(raw):
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    required = {"game_id","game_date","season_type","player_id","player","team","opponent","did_not_play","minutes",*FIELDS.values()}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("Missing required source columns")
    rows, skipped = [], {"nonparticipation":0,"other_season_type":0,"missing_minutes":0}
    quarantined = []
    for r in reader:
        if r["season_type"] != "Regular Season":
            skipped["other_season_type"] += 1
            continue
        if r["did_not_play"] not in ("true","false"):
            raise ValueError("Unknown participation flag")
        if r["did_not_play"] == "true":
            skipped["nonparticipation"] += 1
            continue
        date = datetime.date.fromisoformat(r["game_date"])
        if not datetime.date(2025,10,1) <= date <= datetime.date(2026,4,30):
            raise ValueError("Unexpected historical date")
        if r["minutes"] is not None and not r["minutes"].strip():
            skipped["missing_minutes"] += 1
            quarantined.append({"line":reader.line_num,"gameId":r["game_id"],"playerId":r["player_id"],"team":r["team"],"reason":"MISSING_MINUTES"})
            continue
        try:
            minutes = parse_minutes(r["minutes"])
        except (ValueError, AttributeError) as exc:
            raise ValueError(f"Invalid minutes at CSV line {reader.line_num}, game={r['game_id']}, player={r['player_id']}: {exc}") from exc
        if minutes == 0:
            skipped["nonparticipation"] += 1
            continue
        rows.append({"playerId":r["player_id"],"gameId":r["game_id"],"name":r["player"],"team":ALIASES.get(r["team"],r["team"]),"opponent":ALIASES.get(r["opponent"],r["opponent"]),"date":str(date),"completed":True,"minutes":minutes,**{k:int(r[v]) for k,v in FIELDS.items()}})
    return rows, skipped, quarantined
def main():
    with urllib.request.urlopen(urllib.request.Request(URL,headers={"User-Agent":"PropLock historical research audit"}),timeout=45) as response:
        raw = response.read(LIMIT+1)
    if len(raw)>LIMIT:
        raise ValueError("Download exceeds bounded size")
    rows, skipped, quarantined = normalize(raw)
    out = pathlib.Path("nba-audit")
    out.mkdir(exist_ok=True)
    (out/"quarantine.json").write_text(json.dumps(quarantined,indent=2))
    print(f"Quarantined {len(quarantined)} rows with missing minutes; no participation inferred")
    (out/"normalized.json").write_text(json.dumps(rows,allow_nan=False))
    (out/"source.json").write_text(json.dumps({"source":URL,"upstream":"ESPN via sportsdataverse/hoopR-nba-data and ismayc/nba-season-data","sha256":hashlib.sha256(raw).hexdigest(),"season":"2025-26","scope":"Source-labeled regular season; may include NBA Cup final; completion inferred from historical box scores, not independently corroborated","skipped":skipped,"rows":len(rows)},indent=2))
if __name__ == "__main__":
    main()
