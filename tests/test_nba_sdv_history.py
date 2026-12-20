import importlib.util,pathlib,unittest
s=importlib.util.spec_from_file_location("collector",pathlib.Path(__file__).resolve().parents[1]/"scripts/collect-nba-sdv-history.py")
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class SourceContract(unittest.TestCase):
    def test_team_aliases(self):
        self.assertEqual(m.team("GS"),"GSW")
        self.assertEqual(m.team("WSH"),"WAS")
        with self.assertRaises(ValueError):m.team("UNKNOWN")
    def test_participation(self):
        self.assertAlmostEqual(m.minutes("12:30"),12.5)
        for x in ("0","","-1","105","NaN"):
            with self.assertRaises(ValueError):m.minutes(x)
    def test_counts(self):
        self.assertEqual(m.count("11.0"),11)
        for x in ("","2.5","-1","203"):
            with self.assertRaises(ValueError):m.count(x)
    def test_identity_and_date(self):
        self.assertEqual(m.id("123"),"123")
        self.assertEqual(m.date("2025-10-30",2026),"2025-10-30")
        with self.assertRaises(ValueError):m.id("0")
        with self.assertRaises(ValueError):m.date("2024-10-30",2026)
    def test_source_schema(self):
        with self.assertRaises(ValueError):list(m.table(b"game_id\n123",["game_date"],"fixture"))
    def test_flags(self):
        self.assertTrue(m.flag("TRUE"));self.assertFalse(m.flag("false"))
        with self.assertRaises(ValueError):m.flag("")
