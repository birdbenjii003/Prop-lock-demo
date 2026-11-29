import unittest
from audit_weekly_injury_identity import classify_espn, audit

class WeeklyIDTests(unittest.TestCase):
    def test_exact(self):
        self.assertEqual(classify_espn("12345", "12345"), "exact")
    def test_decimal(self):
        self.assertEqual(classify_espn("12345.00", "12345"), "format_only")
    def test_missing(self):
        for value in ("", None, "NA", "nan"):
            self.assertEqual(classify_espn(value, "12345"), "weekly_id_missing")
    def test_conflict(self):
        for value in ("12346", "12346.0"):
            self.assertEqual(classify_espn(value, "12345"), "weekly_id_conflict")
    def test_invalid(self):
        for value in ("12345.1", "1.2345e4", "-12345"):
            self.assertEqual(classify_espn(value, "12345"), "weekly_id_invalid")
    def test_team_still_required(self):
        injury = dict(gsis_id="00-0031234",full_name="Example Player",team="ATL",season="2026",week="12",game_type="REG")
        player = dict(gsis_id=injury["gsis_id"],espn_id="12345")
        roster = dict(injury,espn_id="12345.0",team="BUF")
        result = audit([injury],[player],[roster],2026,12)
        self.assertEqual(result["counts"],{"weekly_team_mismatch":1})
        self.assertFalse(result["projection_enabled"])

class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.i = dict(gsis_id="00-0031234",full_name="Example Player",team="ATL",season="2026",week="12",game_type="REG")
        self.p = dict(gsis_id=self.i["gsis_id"],espn_id="12345")
        self.r = dict(self.i,espn_id="")
    def check(self, expected, rows=None, players=None):
        result = audit([self.i], [self.p] if players is None else players, [self.r] if rows is None else rows, 2026, 12)
        self.assertEqual(result["counts"], {expected:1})
        self.assertFalse(result["projection_enabled"])
    def test_recover(self):
        self.check("crosswalk_recovered_candidate")
    def test_recovery_name(self):
        self.check("weekly_name_mismatch", [dict(self.r,full_name="Other Player")])
    def test_recovery_team(self):
        self.check("weekly_team_mismatch", [dict(self.r,team="BUF")])
    def test_recovery_week(self):
        self.check("missing_or_ambiguous_weekly_roster", [dict(self.r,week="11")])
    def test_reverse_collision(self):
        self.check("weekly_reverse_conflict", [self.r,dict(self.r,gsis_id="00-0039999",espn_id="12345")])
    def test_explicit_conflict(self):
        self.check("weekly_id_conflict", [dict(self.r,espn_id="99999")])
    def test_crosswalk_conflict(self):
        self.check("conflicting_crosswalk",players=[self.p,dict(self.p,gsis_id="00-0039999")])

if __name__ == "__main__":
    unittest.main()
