import runpy,unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).parents[1]/"scripts/prop-lock-ncaaf-gamebook-expansion-stage14.py"))
def pages(label="#4/#6 Miami (FL)",score=26):
    return ["Sep 20, 2025\nScore by Quarters\nFlorida 0 0 7 0 7\n"+label+" 7 6 0 13 "+str(score)+"\n","Defensive Statistics report\n"+label+"\n12 Player "+label+" 0\n"]
class TestRankLabel(unittest.TestCase):
    def test_exact_rank_label(self):
        out=M["normalize"](pages(),M["S"])
        self.assertIn("Miami (FL) 7 6 0 13 26",out[0])
        self.assertIn("\nMiami (FL)\n",out[1])
        self.assertIn("12 Player #4/#6 Miami (FL) 0",out[1])
    def test_wrong_score(self):
        with self.assertRaisesRegex(ValueError,"RANKED_LABEL_SCORE_CONFLICT"):M["normalize"](pages(score=25),M["S"])
    def test_wrong_team_label(self):
        with self.assertRaisesRegex(ValueError,"RANKED_LABEL_NOT_UNIQUE"):M["normalize"](pages("#4/#6 Miami (OH)"),M["S"])
    def test_missing_defense_heading(self):
        with self.assertRaisesRegex(ValueError,"RANKED_DEFENSIVE_LABEL_NOT_UNIQUE"):M["normalize"](pages()[:1],M["S"])
if __name__=="__main__":unittest.main()
