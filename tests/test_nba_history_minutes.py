import unittest, csv, io
from scripts.probe_nba_history import parse_minutes, normalize, FIELDS

class MinutesTests(unittest.TestCase):
    def test_decimal(self):
        self.assertEqual(parse_minutes("32.5"),32.5)
        self.assertEqual(parse_minutes("0"),0)
    def test_clock(self):
        self.assertEqual(parse_minutes("32:30"),32.5)
        self.assertAlmostEqual(parse_minutes("0:01"),1/60)
        self.assertEqual(parse_minutes("0:00"),0)
    def test_reject(self):
        for value in ("","NA","NaN","inf","-1","32:60","32:5","101","100:01"):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    parse_minutes(value)
class MissingMinutesTests(unittest.TestCase):
    def fixture(self, minutes, dnp="false"):
        row = {"game_id":"001","game_date":"2025-11-01","season_type":"Regular Season","player_id":"123","player":"Example","team":"ATL","opponent":"BOS","did_not_play":dnp,"minutes":minutes,**{v:"0" for v in FIELDS.values()}}
        buf = io.StringIO()
        writer = csv.DictWriter(buf,fieldnames=list(row))
        writer.writeheader()
        writer.writerow(row)
        return buf.getvalue().encode()
    def test_blank_quarantined(self):
        for value in (""," "):
            rows, skipped, q = normalize(self.fixture(value))
            self.assertEqual(rows,[])
            self.assertEqual(skipped["missing_minutes"],1)
            self.assertEqual(q[0]["reason"],"MISSING_MINUTES")
    def test_dnp_distinct_from_missing(self):
        rows, skipped, q = normalize(self.fixture("","true"))
        self.assertEqual(skipped["nonparticipation"],1)
        self.assertEqual(q,[])
    def test_malformed_still_fails(self):
        with self.assertRaises(ValueError):
            normalize(self.fixture("32:60"))
    def test_valid_preserved(self):
        rows, skipped, q = normalize(self.fixture("32:30"))
        self.assertEqual(rows[0]["minutes"],32.5)
        self.assertEqual(q,[])

if __name__ == "__main__":
    unittest.main()
