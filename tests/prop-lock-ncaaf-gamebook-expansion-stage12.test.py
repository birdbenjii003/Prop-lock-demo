import runpy,unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).parents[1]/"scripts/prop-lock-ncaaf-gamebook-expansion-stage12.py"))
class TestAliases(unittest.TestCase):
    def test_exact_label_only(self):
        p=["Score by Quarters\nMississippi State 0 7 14 7 28\nFlorida 7 14 10 14 45\n","Defensive Statistics report\nMississippi State\n12 Player Mississippi State 0\n"]
        out=M["normalize"](p,{"teams":{"Mississippi St.":"344","Florida":"57"}})
        self.assertIn("Mississippi St. 0 7 14 7 28",out[0])
        self.assertIn("\nMississippi St.\n",out[1])
        self.assertIn("12 Player Mississippi State 0",out[1])
    def test_unknown_team_unchanged(self):
        p=["Miami 0 7 14 7 28\n"]
        self.assertEqual(M["normalize"](p,{"teams":{"Texas":"251","Florida":"57"}}),p)
if __name__=="__main__":unittest.main()
