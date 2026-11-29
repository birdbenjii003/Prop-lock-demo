import unittest
from audit_injury_crosswalk import audit_crosswalk

class CrosswalkTests(unittest.TestCase):
    def setUp(self):
        self.injury = dict(gsis_id="00-0031234", full_name="Example Player", team="ATL", season=2026, week=12)
        self.cross = dict(gsis_id="00-0031234", espn_id="12345")
        self.roster = dict(espn_id="12345", full_name="Example Player", team="ATL", season=2026, week=12)

    def check(self, expected, injuries=None, crosswalk=None, rosters=None):
        result = audit_crosswalk([self.injury] if injuries is None else injuries,
                                 [self.cross] if crosswalk is None else crosswalk,
                                 [self.roster] if rosters is None else rosters, 2026, 12)
        self.assertEqual(result["counts"], {expected: 1})
        self.assertFalse(result["projection_enabled"])
        self.assertEqual(len(result["matches"]), int(expected == "identity_matched"))

    def test_exact_match(self):
        self.check("identity_matched")

    def test_missing_crosswalk(self):
        self.check("unmapped", crosswalk=[])

    def test_forward_conflict(self):
        self.check("conflicting_crosswalk", crosswalk=[self.cross, dict(self.cross, espn_id="23456")])

    def test_reverse_conflict(self):
        self.check("conflicting_crosswalk", crosswalk=[self.cross, dict(self.cross, gsis_id="00-0039999")])

    def test_team_mismatch(self):
        self.check("team_mismatch", rosters=[dict(self.roster, team="BUF")])

    def test_name_mismatch(self):
        self.check("name_mismatch", rosters=[dict(self.roster, full_name="Another Player")])

    def test_wrong_week(self):
        self.check("wrong_period", injuries=[dict(self.injury, week=11)])

    def test_duplicate_roster(self):
        self.check("missing_or_ambiguous_roster", rosters=[self.roster, self.roster])

    def test_missing_roster(self):
        self.check("missing_or_ambiguous_roster", rosters=[])

    def test_wrong_roster_week(self):
        self.check("missing_or_ambiguous_roster", rosters=[dict(self.roster, week=11)])

if __name__ == "__main__":
    unittest.main()
