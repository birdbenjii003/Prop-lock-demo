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

    def test_split_headings(self):
        first="\n".join([row("12/01/2026","","","","","",""),row("","07:00 (ET)","","","","",""),row("","","ATL@BOS","","","",""),row("","","","Atlanta Hawks","","",""),row("","","","","Example, Player","Out","Injury")])
        third="\n".join([row("","","","Boston Celtics","","",""),row("","","","","","","NOT YET SUBMITTED")])
        r=extract_layout(layout(first=first,third=third),SAMPLE,"fixture")
        self.assertEqual(len(r["groups"][0]["entries"]),2)
        self.assertFalse(r["groups"][1]["reportSubmitted"])
    def test_orphan_player(self):
        first="\n".join([row("12/01/2026","07:00 (ET)","ATL@BOS","","","",""),row("","","","","Example, Player","Out","Injury")])
        with self.assertRaisesRegex(ValueError, r"Missing team context\nLayout line: \d+"):
            extract_layout(layout(first=first),SAMPLE,"fixture")
    def test_empty_team_heading(self):
        with self.assertRaisesRegex(ValueError,"without explicit report evidence"):
            extract_layout(layout(third=row("","","","Boston Celtics","","","")),SAMPLE,"fixture")

    def test_reason_precedes_centered_identity(self):
        first="\n".join([row("","","","","","","Injury/Illness - Example"),FIRST,row("","","","","","","Management")])
        r=extract_layout(layout(first=first),SAMPLE,"fixture")
        self.assertEqual(len(r["groups"][0]["entries"]),2)
    def test_orphan_submission_marker_rejected(self):
        first="\n".join([row("","","","","","","NOT YET SUBMITTED"),FIRST])
        with self.assertRaisesRegex(ValueError,"Missing team context"):
            extract_layout(layout(first=first),SAMPLE,"fixture")
    def test_reason_with_orphan_status_still_rejected(self):
        first="\n".join([row("","","","","","Out","Injury/Illness"),FIRST])
        with self.assertRaisesRegex(ValueError,"Missing team context"):
            extract_layout(layout(first=first),SAMPLE,"fixture")

    def test_invalid_player_diagnostic(self):
        bad=row("","","","","Example Player","Unknown","Injury")
        with self.assertRaises(ValueError) as error:
            extract_layout(layout(second=bad),SAMPLE,"fixture")
        message=str(error.exception)
        self.assertIn("Invalid player row",message)
        self.assertIn("STATUS_UNRECOGNIZED,NAME_COMMA_COUNT",message)
        self.assertIn("Team: ATL",message)
        self.assertNotIn("Example Player",message)
        self.assertNotIn("Unknown",message)

    def test_reason_overlaps_status_column(self):
        # Synthetic reproduction of the observed column pattern.
        first="\n".join([FIRST,row("","","","","","Injury/Illness -","Example reason"),SECOND])
        result=extract_layout(layout(first=first,second=row("","","","","Third, Player","Out","Injury")),SAMPLE,"fixture")
        self.assertEqual(len(result["groups"][0]["entries"]),3)
    def test_unknown_status_without_name_rejected(self):
        with self.assertRaisesRegex(ValueError,"Invalid player row"):
            extract_layout(layout(second=row("","","","","","Unknown","Injury")),SAMPLE,"fixture")
    def test_submission_marker_crossing_boundary_not_skipped(self):
        with self.assertRaises(ValueError):
            extract_layout(layout(second=row("","","","","","NOT YET SUBMITTED","")),SAMPLE,"fixture")

    def test_unresolved_team_diagnostics(self):
        with self.assertRaises(ValueError) as error:
            extract_layout(layout(third=row("","","","Chicago Bulls","","","NOT YET SUBMITTED")),SAMPLE,"fixture")
        self.assertIn("TEAM_NOT_IN_MATCHUP",str(error.exception))
        self.assertIn("Team code: CHI",str(error.exception))
    def test_unknown_team_label_diagnostics(self):
        with self.assertRaises(ValueError) as error:
            extract_layout(layout(third=row("","","","Unknown label","","","NOT YET SUBMITTED")),SAMPLE,"fixture")
        self.assertIn("UNKNOWN_TEAM_LABEL",str(error.exception))
        self.assertNotIn("Unknown label",str(error.exception))
