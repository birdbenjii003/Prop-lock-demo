import unittest
from scripts.nba_injury_extract import extract_layout
from scripts.probe_nba_official_injury import SAMPLE
def row(*values):
    return "".join(str(v).ljust(w) for v,w in zip(values,[16,15,12,30,28,20,40])).rstrip()
HEADER=row("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason")
TITLE="Injury Report: 12/01/26 04:30 AM"
FIRST=row("12/01/2026","07:00 (ET)","ATL@BOS","Atlanta Hawks","Example, Player","Out","Injury")
SECOND=row("","","","","Other, Player","Questionable","Injury")
THIRD=row("","","","Boston Celtics","","","NOT YET SUBMITTED")
def layout(first=FIRST,second=SECOND,third=THIRD):
    return "\n".join([TITLE,HEADER,first,"Page 1 of 2"])+"\f"+"\n".join([TITLE,second,third,"Page 2 of 2"])
class ExtractTests(unittest.TestCase):
    def test_continuation(self):
        r=extract_layout(layout(),SAMPLE,"fixture")
        self.assertEqual(r["status"],"CANDIDATE_EXTRACTION")
        self.assertEqual(len(r["groups"][0]["entries"]),2)
        self.assertEqual(r["groups"][0]["clockET"],"07:00")
        self.assertFalse(r["groups"][1]["reportSubmitted"])
    def test_duplicate(self):
        with self.assertRaises(ValueError):
            extract_layout(layout(second=row("","","","","Example, Player","Out","Injury")),SAMPLE,"fixture")
    def test_wrong_team(self):
        with self.assertRaises(ValueError):
            extract_layout(layout(third=THIRD.replace("Boston Celtics","Chicago Bulls ")),SAMPLE,"fixture")
    def test_unknown_status(self):
        with self.assertRaises(ValueError):
            extract_layout(layout(second=SECOND.replace("Questionable","Unknown     ")),SAMPLE,"fixture")
    def test_missing_opponent(self):
        with self.assertRaises(ValueError):
            extract_layout(layout(third=row("","","","","Third, Player","Out","Injury")),SAMPLE,"fixture")
