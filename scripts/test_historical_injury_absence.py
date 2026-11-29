import unittest
from audit_historical_injury_absence import audit

class AbsenceAuditTests(unittest.TestCase):
    def setUp(self):
        self.report=dict(gsis_id="00-0031234",season="2025",week="4",team="ATL",report_status="Out")
        self.snap=dict(player_id=self.report["gsis_id"],season="2025",week="4",team="ATL",offense_snaps="0")
    def check(self,reports,snaps,expected):
        result=audit(reports,snaps,2025)
        self.assertEqual(result["counts"],expected)
        self.assertEqual(result["confirmed_inactive"],0)
        self.assertFalse(result["projection_enabled"])
    def test_missing(self):
        self.check([self.report],[],{"out_report_no_snap_record_unconfirmed":1})
    def test_zero(self):
        self.check([self.report],[self.snap],{"out_report_zero_offensive_snaps_unconfirmed":1})
    def test_positive(self):
        self.check([self.report],[dict(self.snap,offense_snaps="12")],{"out_report_positive_offensive_snaps_conflict":1})
    def test_duplicate(self):
        self.check([self.report,self.report],[self.snap],{"duplicate_out_designation_keys":1})
    def test_ambiguous_snap(self):
        self.check([self.report],[self.snap,self.snap],{"ambiguous_snap_record":1})
    def test_wrong_team(self):
        self.check([self.report],[dict(self.snap,team="BUF")],{"out_report_no_snap_record_unconfirmed":1})
    def test_invalid_snaps(self):
        self.check([self.report],[dict(self.snap,offense_snaps="-1")],{"invalid_snap_record":1})
    def test_questionable(self):
        self.check([dict(self.report,report_status="Questionable")],[self.snap],{})

if __name__=="__main__":
    unittest.main()
