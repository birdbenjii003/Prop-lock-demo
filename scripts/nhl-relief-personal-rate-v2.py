"""Reuse pinned regular-season goalie archive parsing for four fixed seasons."""
import json,runpy,sys
from pathlib import Path
base=Path(__file__).with_name("nhl-relief-bulk-evidence-v2.py")
b=runpy.run_path(str(base));assets=json.loads(base.with_suffix(".json").read_text());root=Path(sys.argv[1]);out=[];reports=[]
for year in (2023,2024,2025,2026):
    files={}
    for name in (f"goalie_box_{year}.csv",f"nhl_schedule_{year}.csv"):
        a=next(x for x in assets if x["name"]==name);files[name]=b["load"](root/name,a)
    rows,report=b["season"](files[f"goalie_box_{year}.csv"],files[f"nhl_schedule_{year}.csv"],year)
    if report["matchedBoxGames"]!=1312:raise ValueError("COMPLETE_REGULAR_SEASON_REQUIRED")
    out+=rows;reports.append(report)
Path(sys.argv[2]).write_text(json.dumps({"rows":out,"reports":reports}))
