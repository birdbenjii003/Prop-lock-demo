import unittest
from copy import deepcopy
from injury_research_export import build_export

def fixture():
    row=dict(team="ATL",player_id="00-0031234",teammate_id="00-0035678",metric="targets",position="WR",present_n=5,absence_candidate_n=5,present_mean=4,absence_candidate_mean=7,difference=3,descriptive_standard_error=1)
    row["reliability"]={"status":"directionally_consistent_descriptive","projection_enabled":False}
    row["matchup_context"]={"status":"descriptive_context_matched","matched_n":5,"difference":2,"projection_enabled":False}
    return dict(season="2025",retrospective_only=True,projection_enabled=False,causal_claim=False,final_inactive_verified=False,pregame_timestamp_verified=False,comparisons=[row])

class ExportTests(unittest.TestCase):
    def test_valid(self):
        result=build_export(fixture())
        self.assertTrue(result["research_only"])
        self.assertFalse(result["projection_enabled"])
        self.assertEqual(result["comparisons"][0]["matched_difference"],2)
    def test_empty(self):
        report=fixture()
        report["comparisons"]=[]
        self.assertEqual(build_export(report)["comparisons"],[])
    def test_flags(self):
        for key in ("projection_enabled","causal_claim","final_inactive_verified","pregame_timestamp_verified"):
            report=fixture()
            report[key]=True
            with self.assertRaises(ValueError):
                build_export(report)
    def test_duplicate(self):
        report=fixture()
        report["comparisons"].append(deepcopy(report["comparisons"][0]))
        with self.assertRaises(ValueError):
            build_export(report)
    def test_bad_fields(self):
        for key,value in (("player_id","bad"),("metric","unknown"),("present_n",4),("difference",99),("present_mean",float("nan")),("descriptive_standard_error",-1)):
            report=fixture()
            report["comparisons"][0][key]=value
            with self.assertRaises(ValueError):
                build_export(report)
    def test_context(self):
        report=fixture()
        report["comparisons"][0]["matchup_context"]["matched_n"]=6
        with self.assertRaises(ValueError):
            build_export(report)
    def test_season(self):
        report=fixture()
        report["season"]="2026"
        with self.assertRaises(ValueError):
            build_export(report)
    def test_reliability(self):
        report=fixture()
        report["comparisons"][0]["reliability"]["status"]="guaranteed"
        with self.assertRaises(ValueError):
            build_export(report)

if __name__=="__main__":
    unittest.main()
