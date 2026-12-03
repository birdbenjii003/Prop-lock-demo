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

class HeaderGeometryTests(unittest.TestCase):
    def header_words(self, shift=0):
        from scripts.nba_injury_coordinates import HEADER
        words=[]
        for i,label in enumerate(HEADER):
            x=10+i*100+shift
            for token in label.split():
                width=len(token)*5
                words.append(dict(text=token,x0=x,x1=x+width,top=90,bottom=100))
                x+=width+5
        return words
    def test_headerless_page_inherits_exact_geometry(self):
        from scripts.nba_injury_coordinates import continuation_geometry
        result=continuation_geometry([self.header_words(),[]],[(842,595)]*2)
        self.assertEqual(result[1]["source"],"INHERITED")
        self.assertEqual(result[0]["anchors"],result[1]["anchors"])
        self.assertEqual(len(result[0]["anchors"]),7)
    def test_missing_first_header_fails(self):
        from scripts.nba_injury_coordinates import continuation_geometry
        with self.assertRaisesRegex(ValueError,"first page header missing"):
            continuation_geometry([[],self.header_words()],[(842,595)]*2)
    def test_shifted_header_fails(self):
        from scripts.nba_injury_coordinates import continuation_geometry
        with self.assertRaisesRegex(ValueError,"header shifted"):
            continuation_geometry([self.header_words(),self.header_words(4)],[(842,595)]*2)
    def test_changed_page_size_fails(self):
        from scripts.nba_injury_coordinates import continuation_geometry
        with self.assertRaisesRegex(ValueError,"size changed"):
            continuation_geometry([self.header_words(),[]],[(842,595),(595,842)])
    def test_reversed_word_order_fails(self):
        from scripts.nba_injury_coordinates import header_geometry
        words=self.header_words()
        words[0]["text"]="Wrong"
        self.assertIsNone(header_geometry(words))
    def test_multiple_header_bands_fail(self):
        from scripts.nba_injury_coordinates import header_geometry
        words=self.header_words()
        other=[dict(w,top=120,bottom=130) for w in words]
        with self.assertRaisesRegex(ValueError,"ambiguous"):
            header_geometry(words+other)

class CharacterHeaderTests(unittest.TestCase):
    def chars(self,top=107.74):
        from scripts.nba_injury_coordinates import HEADER
        result=[]
        for i,label in enumerate(HEADER):
            for j,ch in enumerate(label):
                x=10+i*100+j*5
                result.append(dict(text=ch,x0=x,x1=x+4,top=top,bottom=top+10))
        return result
    def test_character_reconstruction(self):
        from scripts.nba_injury_coordinates import header_char_geometry
        self.assertEqual(len(header_char_geometry(self.chars())),7)
    def test_missing_space_still_recognized(self):
        from scripts.nba_injury_coordinates import header_char_geometry
        chars=self.chars()
        self.assertEqual(header_char_geometry(chars),header_char_geometry([c for c in chars if c["text"]!=" "]))
    def test_wrong_character_rejected(self):
        from scripts.nba_injury_coordinates import header_char_geometry
        chars=self.chars()
        chars[0]["text"]="X"
        self.assertIsNone(header_char_geometry(chars))
    def test_distinct_header_bands_rejected(self):
        from scripts.nba_injury_coordinates import header_char_geometry
        with self.assertRaisesRegex(ValueError,"ambiguous"):
            header_char_geometry(self.chars()+self.chars(135))
    def test_continuation_inherits_character_anchors(self):
        from scripts.nba_injury_coordinates import header_char_geometry, continuation_geometry
        result=continuation_geometry([self.chars(),[]],[(842,595)]*2,recognizer=header_char_geometry)
        self.assertEqual(result[1]["source"],"INHERITED")
        self.assertEqual(result[0]["anchors"],result[1]["anchors"])

class BorderlessBodyTests(unittest.TestCase):
    def page(self, number, body="Example, Player Out"):
        lines=[(45,"Injury Report: 12/01/26 04:30 AM")]
        if number==1:
            from scripts.nba_injury_coordinates import HEADER
            lines.append((107," ".join(HEADER)))
        lines.extend([(140,body),(570,f"Page {number} of 2")])
        chars=[]
        for top,line in lines:
            for j,ch in enumerate(line):
                chars.append(dict(text=ch,x0=j*4,x1=j*4+3,top=top,bottom=top+9))
        return chars,"\n".join(line for _,line in lines)
    def test_borderless_continuation_coverage(self):
        from scripts.nba_injury_coordinates import validate_body_geometry
        a,ta=self.page(1)
        b,tb=self.page(2)
        result=validate_body_geometry([a,b],ta+"\f"+tb)
        self.assertEqual([r["bands"] for r in result],[1,1])
    def test_missing_body_character_rejected(self):
        from scripts.nba_injury_coordinates import validate_body_geometry
        a,ta=self.page(1)
        b,tb=self.page(2)
        b=[c for c in b if not(c["top"]==140 and c["x0"]==0)]
        with self.assertRaisesRegex(ValueError,"coverage mismatch"):
            validate_body_geometry([a,b],ta+"\f"+tb)
    def test_extra_body_character_rejected(self):
        from scripts.nba_injury_coordinates import validate_body_geometry
        a,ta=self.page(1)
        b,tb=self.page(2)
        b.append(dict(text="X",x0=400,x1=403,top=140,bottom=149))
        with self.assertRaisesRegex(ValueError,"coverage mismatch"):
            validate_body_geometry([a,b],ta+"\f"+tb)
    def test_missing_footer_rejected(self):
        from scripts.nba_injury_coordinates import validate_body_geometry
        a,ta=self.page(1)
        b,tb=self.page(2)
        with self.assertRaisesRegex(ValueError,"metadata bands"):
            validate_body_geometry([a,[c for c in b if c["top"]!=570]],ta+"\f"+tb)

class BorderlessRecordTests(unittest.TestCase):
    anchors=[(10+i*115,40+i*115) for i in range(7)]
    def band(self, row):
        chars=[]
        for i,value in enumerate(row):
            for j,ch in enumerate(value or ""):
                if ch!=" ":
                    x=self.anchors[i][0]+j*4
                    chars.append(dict(text=ch,x0=x,x1=x+3.8,top=140,bottom=149))
        return chars
    def rows(self, values, page=1):
        from scripts.nba_injury_coordinates import borderless_rows
        return borderless_rows([self.band(r) for r in values],self.anchors,page)
    def test_cross_page_player_context(self):
        first=["12/01/2026","07:00 (ET)","MEM@PHI","Memphis Grizzlies","Example, Player","Out","Reason"]
        continuation=["","","","","Other, Player","Probable","Reason"]
        opponent=["","","","Philadelphia 76ers","","","NOT YET SUBMITTED"]
        groups=extract_tables([self.rows([first]),self.rows([continuation,opponent],2)])
        self.assertEqual([e["name"] for e in groups[0]["entries"]],["Example, Player","Other, Player"])
        self.assertFalse(groups[1]["reportSubmitted"])
    def test_same_clock_new_matchup(self):
        first=["12/01/2026","07:00 (ET)","MEM@PHI","Memphis Grizzlies","","","NONE"]
        second=["","","","Philadelphia 76ers","","","NONE"]
        third=["","","ATL@BOS","Atlanta Hawks","","","NOT YET SUBMITTED"]
        fourth=["","","","Boston Celtics","","","NONE"]
        groups=extract_tables([self.rows([first,second]),self.rows([third,fourth],2)])
        self.assertEqual(groups[2]["clockET"],"07:00")
        self.assertEqual(groups[2]["away"],"ATL")
    def test_reason_only_band_not_player(self):
        rows=self.rows([["","","","","","","Reason continuation"],["","","","","Example, Player","Out",""]])
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0][4:6],["Example, Player","Out"])
    def test_unknown_team_rejected(self):
        with self.assertRaisesRegex(ValueError,"unknown team"):
            self.rows([["","","","Unknown Team","","","NONE"]])
    def test_unknown_status_rejected(self):
        with self.assertRaisesRegex(ValueError,"unknown status"):
            self.rows([["","","","","Example, Player","Unknown",""]])
    def test_independent_pair_check_rejects_wrong_status(self):
        from scripts.nba_injury_coordinates import verify_ordered_records
        groups=[{"entries":[{"name":"Example, Player","status":"OUT"}]}]
        verify_ordered_records(groups,"Example, Player Out Reason")
        with self.assertRaisesRegex(ValueError,"cross-check failed"):
            verify_ordered_records(groups,"Example, Player Probable Reason")
