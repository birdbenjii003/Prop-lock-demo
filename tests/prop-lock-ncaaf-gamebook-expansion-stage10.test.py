import runpy,unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).parents[1]/"scripts/prop-lock-ncaaf-gamebook-expansion-stage10.py"))
sample={**M["S"],"gameId":"401628416"}
def pages(label="Mississippi State",score="14"):
    return ["Nov 09, 2024\nScore by Quarters\n"+label+" 0 7 7 0 "+score+"\nTennessee 7 13 10 3 33\n","Defensive Statistics report\n"+label+"\nPlayer Mississippi State 7\n"]
class TestRecovery(unittest.TestCase):
    def test_exact_alias_normalized(self):
        result=M["normalize"](pages(),sample)
        self.assertIn("Mississippi St. 0 7 7 0 14",result[0])
        self.assertIn("\nMississippi St.\n",result[1])
        self.assertIn("Player Mississippi State 7",result[1])
    def test_wrong_score_rejected(self):
        with self.assertRaisesRegex(ValueError,"RIVALRY_SCORE_TOTAL_CONFLICT"):M["normalize"](pages(score="15"),sample)
    def test_unapproved_label_rejected(self):
        with self.assertRaisesRegex(ValueError,"RIVALRY_SCORE_LABEL_NOT_VERIFIED"):M["normalize"](pages("Mississippi"),sample)
    def test_original_identity_not_assumed(self):
        with self.assertRaisesRegex(ValueError,"DIFFERENT_ROOT_CAUSE"):M["normalize"](pages("Mississippi St."),sample)
if __name__=="__main__":unittest.main()
