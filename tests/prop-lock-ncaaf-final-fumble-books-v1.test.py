import runpy
from pathlib import Path
p=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/prop-lock-ncaaf-final-fumble-books-v1.py"))
s={"gameId":"1","date":"2025-11-01","displayDate":"Nov 01, 2025","teams":{"Vanderbilt":"238","Texas":"251"},"scores":{"Vanderbilt":31,"Texas":34}}
score="Nov 01, 2025\nScore by quarters\nVanderbilt 0 7 3 21 31\nTexas 17 7 10 0 34\n"
team="Nov 01, 2025\nTeam Statistics report\nFULL GAME VAN TEX\nFumbles: Number-Lost 1-1 0-0\nInterceptions: Number-Yds-TD 1--2-0 0-0-0\n"
q=p["parse"]([score,team],s)
assert q["columns"][0]["fumbles"]==1 and q["columns"][0]["interceptionYards"]==-2
try:p["parse"]([score,team.replace("1-1 0-0","0-1 0-0")],s);raise AssertionError("invalid lost accepted")
except ValueError:pass
print("School turnover totals parser tests passed")

individual="Individual Statistics report\nNov 01, 2025\nFUMBLES\nVanderbilt - Diego Pavia 1-1\nTexas - None\n"
assert p["individual_fumbles"]([individual],s)=={"238":[{"name":"Diego Pavia","fumbles":1,"lost":1}],"251":[]}
