import unittest
from datetime import datetime, timezone
from probe_nflverse_injuries import audit

NOW = datetime(2026, 11, 29, tzinfo=timezone.utc)
def sample(field, player="00-0031234", stamp="2026-11-28T12:00:00Z"):
    return f"season,{field},week,team,gsis_id,full_name,report_status,practice_status,date_modified\n2026,REG,12,ATL,{player},Example Player,Questionable,Limited,{stamp}\n"

class ProbeTests(unittest.TestCase):
    def test_schema_aliases(self):
        for field in ("game_type", "season_type"):
            result = audit(sample(field), 2026, 12, NOW)
            self.assertEqual(result["counts"]["candidate_rows"], 1)
            self.assertFalse(result["projection_enabled"])
    def test_invalid_identity(self):
        result = audit(sample("game_type", "123"), 2026, 12, NOW)
        self.assertEqual(result["counts"]["invalid_id"], 1)
    def test_stale_identity(self):
        result = audit(sample("game_type", stamp="2026-11-20T12:00:00Z"), 2026, 12, NOW)
        self.assertEqual(result["counts"]["stale_or_future"], 1)
    def test_snapshot_without_individual_timestamp(self):
        raw = "season,game_type,season_type,week,team,gsis_id,full_name,report_status,practice_status\n2026,REG,REG,12,ATL,00-0031234,Example Player,Questionable,Limited\n"
        published = datetime(2026, 11, 28, tzinfo=timezone.utc)
        result = audit(raw, 2026, 12, NOW, published)
        self.assertTrue(result["dataset_current"])
        self.assertEqual(result["counts"]["individual_freshness_unknown"], 1)
        self.assertEqual(result["counts"]["candidate_rows"], 1)
        self.assertFalse(result["projection_enabled"])
        self.assertFalse(audit(raw, 2026, 12, NOW)["dataset_current"])
        self.assertFalse(audit(raw, 2026, 12, NOW, datetime(2026, 11, 20, tzinfo=timezone.utc))["dataset_current"])
    def test_missing_schema(self):
        with self.assertRaisesRegex(ValueError, "available"):
            audit("season,week\n2026,12\n", 2026, 12, NOW)

if __name__ == "__main__":
    unittest.main()
