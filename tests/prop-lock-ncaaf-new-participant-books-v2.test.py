import runpy
from pathlib import Path
p=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/prop-lock-ncaaf-new-participant-books-v2.py"))
s={"teams":{"Texas":"251","Kentucky":"96"},"scores":{"Texas":16,"Kentucky":13},"displayDate":"Oct 18, 2025"}
page="Oct 18, 2025\nScore by quarters\nTexas 0 3 7 0 6 16\nKentucky 3 0 0 7 3 13\n"
assert p["score_proof"]([page],s)=={"251":16,"96":13}
try:p["score_proof"]([page.replace("6 16","5 16")],s);raise AssertionError("bad overtime accepted")
except ValueError:pass
print("Overtime scoreboard proof verified")
