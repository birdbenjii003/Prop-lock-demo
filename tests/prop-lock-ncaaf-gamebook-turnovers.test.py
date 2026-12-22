import unittest,runpy
from pathlib import Path
m=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/prop-lock-ncaaf-gamebook-turnovers.py"))
def fixture():
    first="Sep 14, 2024\nSCORE BY QUARTERS\nAlabama 7 14 14 7 42\nWisconsin 3 0 7 0 10"
    header="# Name Solo Ast Total Sacks-Yds TFL-Yds FF FR-Yds Int-Yds BrUp Blks QBH"
    body="Defensive Statistics report\nSep 14, 2024\nFULL GAME"
    for team in ("ALABAMA","WISCONSIN"):
        body+="\n"+team+"\n"+header+"\n2 Example Player 1 1 2 0.0-0 0.0-0 0 1-0 0-0 0 0 0\nTotals 1 1 2 0.0-0 0.0-0 0 1-0 0-0 0 0 0"
    return [first,"","",body]
class T(unittest.TestCase):
    def test_explicit_zero(self):
        r=m["extract"](fixture(),m["SAMPLES"][0]);self.assertEqual(len(r["rows"]),2);self.assertEqual(r["rows"][0]["stats"]["interceptions"],0)
    def test_no_dash_zero(self):
        p=fixture();p[3]=p[3].replace("0-0 0 0 0","- 0 0 0",1)
        with self.assertRaises(ValueError):m["extract"](p,m["SAMPLES"][0])
    def test_reconciliation_conflict(self):
        p=fixture();p[3]=p[3].replace("Totals 1 1 2 0.0-0 0.0-0 0 1-0","Totals 1 1 2 0.0-0 0.0-0 0 2-0",1)
        with self.assertRaisesRegex(ValueError,"RECONCILIATION"):m["extract"](p,m["SAMPLES"][0])
    def test_score_conflict(self):
        p=fixture();p[0]=p[0].replace("42","41")
        with self.assertRaisesRegex(ValueError,"SCORE"):m["extract"](p,m["SAMPLES"][0])
if __name__=="__main__": unittest.main()
