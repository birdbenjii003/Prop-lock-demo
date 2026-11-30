import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("audit",Path(__file__).resolve().parents[1]/"scripts/deep-dive-estimator-audit.py")
a=importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)
class Tests(unittest.TestCase):
    def fixture(self):
        return [dict(player_id=f"p{p}",season=str(y),week=str(w),season_type="REG",rushing_yards=str(20+p+w),carries="10") for p in range(16) for y in range(2023,2027) for w in range(1,9)]
    def test_baseline(self):
        self.assertEqual(a.estimates([1,2,3,4,5])["baseline"],a.cal.predict([1,2,3,4,5]))
        self.assertEqual(a.estimates([1,2]),{})
    def test_duplicate(self):
        rows=self.fixture()
        with self.assertRaises(ValueError):a.collect(rows+[rows[0]])
    def test_prior_only(self):
        rows=self.fixture()
        before=a.collect(rows)
        rows[-1]["rushing_yards"]="999"
        after=a.collect(rows)
        self.assertEqual(before["rushing_yards"][2024],after["rushing_yards"][2024])
        self.assertEqual(before["rushing_yards"][2025],after["rushing_yards"][2025])
        self.assertEqual(before["rushing_yards"][2026][-1]["predictions"],after["rushing_yards"][2026][-1]["predictions"])
    def test_selection_and_radius_frozen(self):
        rows=self.fixture()
        before=a.audit(rows)["groups"]["rushing_yards"]
        for r in rows:
            if r["season"]=="2026":r["rushing_yards"]="500"
        after=a.audit(rows)["groups"]["rushing_yards"]
        self.assertEqual(before["selected"],after["selected"])
        for model in before["evaluation"]:
            self.assertEqual(before["evaluation"][model]["radius"],after["evaluation"][model]["radius"])
    def test_activity_prior_only(self):
        rows=self.fixture()
        for r in rows:r["carries"]="0"
        rows[-1]["carries"]="50"
        self.assertEqual(a.collect(rows)["rushing_yards"][2026],[])
    def test_sparse(self):
        self.assertIsNone(a.choose([]))
        self.assertFalse(a.audit([])["production_changes"])
if __name__=="__main__":unittest.main()
