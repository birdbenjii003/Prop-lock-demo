import datetime as dt
import unittest
from scripts.probe_nba_official_injury import inspect_layout, report_filename, SAMPLE

LAYOUT = """Injury Report: 12/01/26 04:30 AM
Game Date Game Time Matchup Team Player Name Current Status Reason
12/01/2026 07:00 (ET) ATL@BOS Atlanta Hawks Example, Player Out
Boston Celtics NOT YET SUBMITTED
Page 1 of 1
"""
class ProbeTests(unittest.TestCase):
    def test_format(self):
        result = inspect_layout(LAYOUT, SAMPLE, "fixture")
        self.assertEqual(result["status"], "FORMAT_PROBE_ONLY")
        self.assertEqual(result["unsubmitted_markers"], 1)
    def test_timestamp(self):
        with self.assertRaises(ValueError):
            inspect_layout(LAYOUT.replace("04:30","04:45"), SAMPLE, "fixture")
    def test_columns(self):
        with self.assertRaises(ValueError):
            inspect_layout(LAYOUT.replace("Current Status","Other"), SAMPLE, "fixture")
    def test_pages(self):
        with self.assertRaises(ValueError):
            inspect_layout(LAYOUT.replace("Page 1 of 1","Page 1 of 2"), SAMPLE, "fixture")
    def test_slot(self):
        now = dt.datetime(2026,12,1,9,37,tzinfo=dt.timezone.utc)
        self.assertEqual(report_filename(now), SAMPLE)

if __name__ == "__main__":
    unittest.main()
