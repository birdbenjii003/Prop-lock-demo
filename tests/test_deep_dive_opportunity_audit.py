import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("audit",Path(__file__).resolve().parents[1]/"scripts/deep-dive-opportunity-audit.py")
a=importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)
class Tests(unittest.TestCase):
    def fixture(self):
        return [dict(player_id=f"p{p}",season=str(y),week=str(w),season_type="REG",rushing_yards=str(20+p+w),carries="10") for p in range(16) for y in range(2023,2027) for w in range(1,9)]
    def test_ratio(self):
        self.assertEqual(a.opportunity([(20,10)]*5),20)
    def test_zero(self):
        self.assertEqual(a.opportunity([(20,10)]*4+[(0,0)]),16)
        self.assertIsNone(a.opportunity([(0,0)]*5))
    def test_missing(self):
        self.assertIsNone(a.opportunity([(20,10)]*4+[(0,None)]))
        self.assertIsNone(a.opportunity([(20,10)]*4))
    def test_duplicate(self):
        rows=self.fixture()
        with self.assertRaises(ValueError):a.collect(rows+[rows[0]])
    def test_prior_only(self):
        rows=self.fixture()
        before=a.collect(rows)[0]
        rows[-1]["rushing_yards"]="999"
        rows[-1]["carries"]="99"
        after=a.collect(rows)[0]
        self.assertEqual(before["rushing_yards"][2024],after["rushing_yards"][2024])
        self.assertEqual(before["rushing_yards"][2025],after["rushing_yards"][2025])
        for m in a.MODELS:
            self.assertEqual(before["rushing_yards"][2026][-1][m],after["rushing_yards"][2026][-1][m])
    def test_calibration_frozen(self):
        rows=self.fixture()
        before=a.audit(rows)["groups"]["rushing_yards"]
        for r in rows:
            if r["season"]=="2026":r["rushing_yards"]="500"
        after=a.audit(rows)["groups"]["rushing_yards"]
        self.assertEqual(before["selected"],after["selected"])
        for m in a.MODELS:
            self.assertEqual(before["evaluation"][m]["radius"],after["evaluation"][m]["radius"])
    def test_sparse(self):
        self.assertEqual(a.audit([])["groups"]["rushing_yards"]["status"],"insufficient_evidence")
        self.assertFalse(a.audit([])["production_changes"])
    def test_missing_coverage(self):
        rows=self.fixture()
        rows[5]["carries"]=""
        groups,coverage=a.collect(rows)
        self.assertLessEqual(len(groups["rushing_yards"][2024]),coverage["rushing_yards"][2024])
if __name__=="__main__":unittest.main()
