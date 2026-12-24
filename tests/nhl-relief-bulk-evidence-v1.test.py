import runpy,unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).parents[1]/"scripts"/"nhl-relief-bulk-evidence-v1.py"))
s={"game_id":"2025020001","game_date":"2025-10-01","home_team_abbr":"AAA","away_team_abbr":"BBB","game_state":"FINAL"}
h={"game_id":s["game_id"],"home_away":"home","team_id":"1","team_abbrev":"AAA","player_id":"42","player_name":"Home","starter":"TRUE","toi":"60:00","saves":"20","shots_against":"21","goals_against":"1"}
a={**h,"home_away":"away","team_id":"2","team_abbrev":"BBB","player_id":"43","player_name":"Away","starter":"FALSE","toi":"30:00"}
class Test(unittest.TestCase):
    def test_roles(self):
        rows,r=M["season"]([h,a],[s],2026)
        self.assertEqual(len(rows),2);self.assertEqual(r["reliefRows"],1)
        self.assertEqual(rows[1]["opp"],"1")
    def test_invalid_arithmetic_not_zero(self):
        rows,r=M["season"]([h,{**a,"saves":"19"}],[s],2026)
        self.assertEqual(len(rows),1);self.assertEqual(r["withheld"]["INVALID_ROLE_TOI_OR_COUNTS"],1)
if __name__=="__main__":unittest.main()
