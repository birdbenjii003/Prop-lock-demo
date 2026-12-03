import unittest
from scripts.nba_injury_coordinates import extract_tables, page_tables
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


class FakeTable:
    def __init__(self,y,rows):
        self.bbox=(0,y,100,y+5)
        self.rows=rows
    def extract(self):
        return self.rows

class MultipleTableTests(unittest.TestCase):
    def test_multiple_regions_in_reading_order(self):
        tables=page_tables([FakeTable(20,[B]),FakeTable(10,[A])],1)
        self.assertEqual([g["team"] for g in extract_tables(tables)],["MEM","PHI"])
    def test_exact_document_title_is_not_data(self):
        tables=page_tables([FakeTable(0,[["Injury Report: 12/01/26 04:30 AM"]]),FakeTable(10,[A,B])],1)
        self.assertEqual(len(extract_tables(tables)),2)
    def test_unknown_region_fails_closed(self):
        with self.assertRaisesRegex(ValueError,"unsupported table geometry"):
            page_tables([FakeTable(0,[["Unknown region"]]),FakeTable(10,[A,B])],1)

    def test_two_column_metadata_title(self):
        tables=page_tables([FakeTable(0,[["Injury Report:", "12/01/26 04:30 AM"]]),FakeTable(10,[A,B])],1)
        self.assertEqual(len(extract_tables(tables)),2)
    def test_two_column_data_not_discarded(self):
        with self.assertRaises(ValueError) as error:
            page_tables([FakeTable(0,[["Example, Player","Out"]]),FakeTable(10,[A,B])],1)
        message=str(error.exception)
        self.assertIn("REPORT_DATA_MARKER:Out",message)
        self.assertIn("Bounds:",message)
        self.assertNotIn("Example, Player",message)

    def test_duplicate_title_banner(self):
        title="Injury Report: 12/01/26 04:30 AM"
        banner=FakeTable(36.8,[[title,title]])
        tables=page_tables([banner,FakeTable(100,[A,B])],1)
        self.assertEqual(len(extract_tables(tables)),2)
    def test_duplicate_title_outside_banner_rejected(self):
        title="Injury Report: 12/01/26 04:30 AM"
        with self.assertRaisesRegex(ValueError,"unsupported table geometry"):
            page_tables([FakeTable(120,[[title,title]]),FakeTable(150,[A,B])],1)
    def test_mixed_banner_data_rejected(self):
        with self.assertRaisesRegex(ValueError,"unsupported table geometry"):
            page_tables([FakeTable(36.8,[["Injury Report: 12/01/26 04:30 AM","Out"]]),FakeTable(100,[A,B])],1)
