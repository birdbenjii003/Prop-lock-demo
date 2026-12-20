import datetime as dt
import importlib.util
import unittest

spec=importlib.util.spec_from_file_location("crosswalk","scripts/collect-nfl-player-crosswalk.py")
crosswalk=importlib.util.module_from_spec(spec)
spec.loader.exec_module(crosswalk)
NOW=dt.datetime(2026,12,20,tzinfo=dt.timezone.utc)

class CrosswalkTest(unittest.TestCase):
    def test_exact_ids_and_conflicts_preserved(self):
        raw="gsis_id,espn_id,display_name,position\n00-0000001,11,Fixture,RB\n00-0000001,12,Fixture,RB\n00-0000002,11,Other,QB\n00-0000001,11,Fixture,RB\n,13,Unknown,RB\n00-0000003,,Missing,RB\n"
        result=crosswalk.convert(raw,NOW)
        self.assertEqual(result["count"],3)
        self.assertEqual(result["verification"],"unverified")
        self.assertEqual({x["espnId"] for x in result["entries"] if x["gsisId"]=="00-0000001"},{"11","12"})
    def test_missing_fields_and_empty_rejected(self):
        for raw in ["gsis_id,display_name\n00-0000001,Fixture\n","gsis_id,espn_id,display_name\n,11,Fixture\n"]:
            with self.assertRaises(ValueError):
                crosswalk.convert(raw,NOW)

if __name__=="__main__":
    unittest.main()
