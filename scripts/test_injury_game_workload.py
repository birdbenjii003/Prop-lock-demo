import unittest
from audit_injury_game_workload import audit

class WorkloadTests(unittest.TestCase):
    def setUp(self):
        self.i = dict(gsis_id="00-0031234",season="2025",week="4",team="ATL",full_name="Example Player",game_type="REG",report_status="Out")
        self.r = dict(self.i,status="INA")
        self.g = dict(season="2025",week="4",game_type="REG",game_id="2025_04_BUF_ATL",home_team="ATL",away_team="BUF",home_score="21",away_score="0")
        self.s = dict(season="2025",week="4",season_type="REG",player_id="00-0035678",team="ATL",opponent_team="BUF",targets="5",carries="0")

    def check(self, key, pairs=0, injuries=None, rosters=None, games=None, stats=None):
        result=audit([self.i] if injuries is None else injuries,[self.r] if rosters is None else rosters,[self.g] if games is None else games,[self.s] if stats is None else stats,2025)
        self.assertEqual(result["counts"].get(key,0),1)
        self.assertEqual(result["candidate_player_game_pairs"],pairs)
        self.assertFalse(result["final_inactive_verified"])
        self.assertFalse(result["pregame_timestamp_verified"])
        self.assertFalse(result["projection_enabled"])
        self.assertFalse(result["causal_claim"])

    def test_valid(self):
        self.check("scored_game_with_workload",1)
    def test_missing_score(self):
        self.check("missing_final_score_evidence",games=[dict(self.g,home_score="")])
    def test_missing_game(self):
        self.check("missing_or_ambiguous_game",games=[])
    def test_duplicate_game(self):
        self.check("missing_or_ambiguous_game",games=[self.g,self.g])
    def test_absent_player_stats(self):
        self.check("absent_player_stat_row_conflict",stats=[self.s,dict(self.s,player_id=self.i["gsis_id"])])
    def test_duplicate_stats(self):
        self.check("no_eligible_workload",stats=[self.s,self.s])
    def test_wrong_opponent(self):
        self.check("no_eligible_workload",stats=[dict(self.s,opponent_team="NYJ")])
    def test_invalid_metric(self):
        self.check("no_eligible_workload",stats=[dict(self.s,targets="-1")])
    def test_no_opportunities(self):
        self.check("no_eligible_workload",stats=[dict(self.s,targets="0")])
    def test_wrong_period(self):
        self.check("no_eligible_workload",stats=[dict(self.s,season="2024")])
    def test_conflicting_roster(self):
        result=audit([self.i],[dict(self.r,team="BUF")],[self.g],[self.s],2025)
        self.assertEqual(result["candidate_player_game_pairs"],0)
        self.assertEqual(result["counts"],{})

if __name__=="__main__":
    unittest.main()
