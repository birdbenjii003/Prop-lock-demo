import unittest
from research_injury_workload import audit

P="00-0031234"
A="00-0035678"

def fixture():
    injuries,rosters,games,stats=[],[],[],[]
    for w in range(1,11):
        base=dict(season="2025",week=str(w))
        games.append(dict(base,game_type="REG",game_id=f"game{w}",home_team="ATL",away_team="BUF",home_score="21",away_score="0"))
        stats.append(dict(base,season_type="REG",player_id=P,position="RB",team="ATL",opponent_team="BUF",targets="2" if w<=5 else "4",carries="0" if w<=5 else "5"))
        if w<=5:
            stats.append(dict(base,season_type="REG",player_id=A,position="RB",team="ATL",opponent_team="BUF",targets="1",carries="0"))
        else:
            injuries.append(dict(base,game_type="REG",gsis_id=A,team="ATL",full_name="Example Teammate",report_status="Out"))
            rosters.append(dict(base,game_type="REG",gsis_id=A,team="ATL",full_name="Example Teammate",status="INA"))
    return injuries,rosters,games,stats

class ResearchTests(unittest.TestCase):
    def run_audit(self, data):
        result=audit(*data,2025)
        self.assertFalse(result["projection_enabled"])
        self.assertFalse(result["causal_claim"])
        self.assertFalse(result["final_inactive_verified"])
        self.assertFalse(result["pregame_timestamp_verified"])
        return result
    def test_comparison_and_recorded_zeros(self):
        r=self.run_audit(fixture())
        self.assertEqual(r["counts"]["adequate_sample"],1)
        metrics={x["metric"]:x for x in r["comparisons"]}
        self.assertEqual(metrics["targets"]["difference"],2)
        self.assertEqual(metrics["carries"]["difference"],5)
        self.assertEqual(metrics["carries"]["present_mean"],0)
        self.assertEqual(metrics["targets"]["absence_candidate_n"],5)
    def test_missing_row_not_zero(self):
        data=fixture()
        data[3].pop()
        self.assertEqual(self.run_audit(data)["comparisons"],[])
    def test_missing_inactive_evidence(self):
        data=fixture()
        data[1].pop()
        self.assertEqual(self.run_audit(data)["comparisons"],[])
    def test_conflicting_absence_participation(self):
        data=fixture()
        data[3].append(dict(data[3][0],player_id=A,week="10"))
        self.assertEqual(self.run_audit(data)["comparisons"],[])
    def test_duplicate_player_week(self):
        data=fixture()
        data[3].append(dict(data[3][-1]))
        self.assertEqual(self.run_audit(data)["comparisons"],[])
    def test_invalid_score(self):
        data=fixture()
        data[2][-1]["home_score"]=""
        self.assertEqual(self.run_audit(data)["comparisons"],[])
    def test_wrong_opponent(self):
        data=fixture()
        data[3][-1]["opponent_team"]="NYJ"
        self.assertEqual(self.run_audit(data)["comparisons"],[])
    def test_wrong_name(self):
        data=fixture()
        data[1][-1]["full_name"]="Different Name"
        self.assertEqual(self.run_audit(data)["comparisons"],[])
    def test_non_skill_role(self):
        data=fixture()
        for row in data[3]:
            if row["player_id"]==P:
                row["position"]="OT"
        r=self.run_audit(data)
        self.assertEqual(r["comparisons"],[])
        self.assertEqual(r["counts"]["non_skill_or_unknown_role_pairs"],1)
    def test_all_zero_metric(self):
        data=fixture()
        for row in data[3]:
            if row["player_id"]==P:
                row["carries"]="0"
        r=self.run_audit(data)
        self.assertEqual([x["metric"] for x in r["comparisons"]],["targets","observed_targets_share"])
        self.assertEqual(r["counts"]["all_zero_metrics"],1)
    def test_snap_comparison(self):
        snaps=[dict(player_id=P,season="2025",week=str(w),team="ATL",offense_snaps="30" if w<=5 else "45",offense_pct="0.5" if w<=5 else "0.75") for w in range(1,11)]
        r=audit(*fixture(),2025,snaps)
        metrics={x["metric"]:x for x in r["comparisons"]}
        self.assertEqual(metrics["snaps"]["difference"],15)
        self.assertAlmostEqual(metrics["snap_share"]["difference"],.25)
        self.assertAlmostEqual(metrics["observed_targets_share"]["difference"],1/3)
        self.assertEqual(r["snap_coverage"]["snap_matched"],10)
        self.assertFalse(r["projection_enabled"])
    def test_duplicate_snap_excluded(self):
        snaps=[dict(player_id=P,season="2025",week=str(w),team="ATL",offense_snaps="30",offense_pct="0.5") for w in range(1,11)]
        r=audit(*fixture(),2025,snaps+[dict(snaps[0])])
        self.assertNotIn("snaps",[x["metric"] for x in r["comparisons"]])
        self.assertEqual(r["snap_coverage"]["snap_matched"],9)
    def test_invalid_snap_excluded(self):
        snaps=[dict(player_id=P,season="2025",week=str(w),team="ATL",offense_snaps="30",offense_pct="0.5") for w in range(1,11)]
        snaps[0]["offense_pct"]="nan"
        r=audit(*fixture(),2025,snaps)
        self.assertEqual(r["snap_coverage"]["snap_invalid"],1)
        self.assertNotIn("snap_share",[x["metric"] for x in r["comparisons"]])
    def test_nonzero_uncertainty(self):
        data=fixture()
        data[3][-1]["targets"]="9"
        r=self.run_audit(data)
        self.assertGreater(next(x for x in r["comparisons"] if x["metric"]=="targets")["descriptive_standard_error"],0)

if __name__=="__main__":
    unittest.main()
