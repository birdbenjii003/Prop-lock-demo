import unittest
from audit_weekly_inactive_evidence import audit

class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.i=dict(gsis_id="00-0031234",season="2025",week="4",team="ATL",full_name="Example Player",game_type="REG",report_status="Out")
        self.r=dict(self.i,status="INA")
    def check(self, expected, injuries=None, weekly=None):
        result=audit([self.i] if injuries is None else injuries,[self.r] if weekly is None else weekly,2025)
        self.assertEqual(result["counts"],expected)
        self.assertEqual(result["confirmed_inactive"],0)
        self.assertFalse(result["projection_enabled"])
    def test_inactive(self):
        self.check({"out_and_weekly_inactive_candidate":1})
    def test_active(self):
        self.check({"out_and_active_conflict":1},weekly=[dict(self.r,status="ACT")])
    def test_suspended(self):
        self.check({"other_or_unknown_roster_status":1},weekly=[dict(self.r,status="SUS")])
    def test_missing(self):
        self.check({"missing_or_ambiguous_evidence":1},weekly=[])
    def test_duplicate(self):
        self.check({"missing_or_ambiguous_evidence":1},weekly=[self.r,self.r])
    def test_conflicting_reports(self):
        self.check({"missing_or_ambiguous_evidence":1},injuries=[self.i,dict(self.i,report_status="Questionable")])
    def test_team(self):
        self.check({"identity_conflict":1},weekly=[dict(self.r,team="BUF")])
    def test_name(self):
        self.check({"identity_conflict":1},weekly=[dict(self.r,full_name="Another Player")])
    def test_wrong_week(self):
        self.check({"missing_or_ambiguous_evidence":1},weekly=[dict(self.r,week="5")])
    def test_questionable(self):
        self.check({},injuries=[dict(self.i,report_status="Questionable")])

if __name__=="__main__":
    unittest.main()
