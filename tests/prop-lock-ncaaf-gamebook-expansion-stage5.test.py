import unittest,runpy
from pathlib import Path
root=Path(__file__).resolve().parents[1]
m=runpy.run_path(str(root/"scripts/prop-lock-ncaaf-gamebook-expansion-stage5.py"))
sample={"gameId":"401752665","date":"2025-08-30","displayDate":"Aug 30, 2025","teams":{"Alabama":"333","Florida St.":"52"},"scores":{"Alabama":17,"Florida St.":31}}
def fixture():
    first="Aug 30, 2025\nSCORE BY QUARTERS\nAlabama 7 0 3 7 17\nFlorida St. 7 10 7 7 31"
    h="# Name Solo Ast Total Sacks-Yds TFL-Yds FF FR-Yds Int-Yds BrUp Blks QBH"
    body="Defensive Statistics report\nAug 30, 2025\nFULL GAME\nALABAMA\n"+h+"\n72 Parker Brailsford 0 0 0 0.0-0 0.0-0 0 0-13 0-0 0 0 0\n9 Example Defender 1 0 1 0.0-0 0.0-0 0 1-0 0-0 0 0 0\nTotals 1 0 1 0.0-0 0.0-0 0 1-13 0-0 0 0 0\nFLORIDA ST.\n"+h+"\n3 Example Opponent 1 0 1 0.0-0 0.0-0 0 0-0 0-0 0 0 0\nTotals 1 0 1 0.0-0 0.0-0 0 0-0 0-0 0 0 0"
    play="Play By Play report\nAug 30, 2025\n#15 T.Simpson sacked for loss (#5 D.Lyons), fumble by #15 T.Simpson\nrecovered by ALA #72 P.Brailsford at FSU35 #72 P.Brailsford return 13 yards to the FSU22"
    return [first,"","",body,play]
class T(unittest.TestCase):
    def test_verified_source(self):
        result=m["verified_extract"](fixture(),sample)
        self.assertEqual([r["stats"]["defensiveRecoveries"] for r in result["rows"]],[0,1,0])
    def test_legacy_strict(self):
        with self.assertRaisesRegex(ValueError,"ZERO_COUNT_YARDS_CONFLICT"):m["M"]["extract"](fixture(),sample)
    def test_missing_play(self):
        p=fixture();p[-1]=""
        with self.assertRaisesRegex(ValueError,"OWN_FUMBLE_PLAY_UNVERIFIED"):m["verified_extract"](p,sample)
    def test_wrong_row(self):
        p=fixture();p[3]=p[3].replace("72 Parker Brailsford","70 Other Player")
        with self.assertRaisesRegex(ValueError,"ZERO_COUNT_YARDS_CONFLICT"):m["verified_extract"](p,sample)
    def test_wrong_yards(self):
        p=fixture();p[3]=p[3].replace("0-13","0-14")
        with self.assertRaisesRegex(ValueError,"OWN_FUMBLE_ROW_CONFLICT"):m["verified_extract"](p,sample)
    def test_interception_guard(self):
        p=fixture();p[3]=p[3].replace("0-13 0-0","0-13 0-5")
        with self.assertRaisesRegex(ValueError,"ZERO_COUNT_YARDS_CONFLICT"):m["verified_extract"](p,sample)
    def test_duplicate_play(self):
        p=fixture();p.append(p[-1])
        with self.assertRaisesRegex(ValueError,"OWN_FUMBLE_PLAY_UNVERIFIED"):m["verified_extract"](p,sample)
if __name__=="__main__":unittest.main()
