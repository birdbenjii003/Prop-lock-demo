import unittest
from injury_workload_reliability import reliability

class ReliabilityTests(unittest.TestCase):
    def check(self,p,a,status,context=None):
        r=reliability(p,a,context or {"status":"descriptive_context_matched","difference":3})
        self.assertEqual(r["status"],status)
        self.assertFalse(r["projection_enabled"])
        return r
    def test_stable(self):
        r=self.check([2]*5,[5]*5,"directionally_consistent_descriptive")
        self.assertEqual(r["leave_one_out_min"],3)
        self.assertEqual(r["leave_one_out_max"],3)
    def test_outlier(self):
        self.check([2]*5,[1,1,1,1,20],"single_game_sensitive")
    def test_context_conflict(self):
        self.check([2]*5,[5]*5,"context_disagreement",{"status":"descriptive_context_matched","difference":-1})
    def test_context_missing(self):
        self.check([2]*5,[5]*5,"stable_raw_context_insufficient",{"status":"insufficient_context_matches","difference":None})
    def test_no_difference(self):
        self.check([2]*5,[2]*5,"no_observed_difference")
    def test_small_sample(self):
        self.check([2]*4,[5]*5,"insufficient_or_invalid")
    def test_invalid(self):
        self.check([2]*4+[float("nan")],[5]*5,"insufficient_or_invalid")
    def test_negative(self):
        self.check([5]*5,[2]*5,"directionally_consistent_descriptive",{"status":"descriptive_context_matched","difference":-3})

if __name__=="__main__":
    unittest.main()
