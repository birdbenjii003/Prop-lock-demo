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

if __name__ == "__main__":
    unittest.main()
