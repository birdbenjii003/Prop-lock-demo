import unittest
from scripts.nba_injury_coordinates import extract_tables
A=["12/01/2026","07:00 (ET)","MEM@PHI","Memphis\nGrizzlies","Example, Player","Out","Reason"]
B=[None,None,None,"Philadelphia 76ers","NOT YET SUBMITTED",None,None]
class CoordinateTests(unittest.TestCase):
    def test_wrapped_team_and_merged_submission(self):
        groups=extract_tables([[A],[B]])
        self.assertEqual(groups[0]["team"],"MEM")
        self.assertEqual(groups[0]["entries"][0]["status"],"OUT")
        self.assertFalse(groups[1]["reportSubmitted"])
    def test_unknown_team(self):
        with self.assertRaises(ValueError):
            extract_tables([[A,[None,None,None,"Unknown",None,None,"NONE"]]])
    def test_orphan_status(self):
        with self.assertRaises(ValueError):
            extract_tables([[A,[None,None,None,None,None,"Out","Reason"],B]])
    def test_missing_opponent(self):
        with self.assertRaises(ValueError):
            extract_tables([[A]])
    def test_duplicate_player(self):
        with self.assertRaises(ValueError):
            extract_tables([[A,[None,None,None,None,"Example, Player","Out","Reason"],B]])
