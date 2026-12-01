import unittest
from scripts.probe_nba_history import parse_minutes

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
if __name__ == "__main__":
    unittest.main()
