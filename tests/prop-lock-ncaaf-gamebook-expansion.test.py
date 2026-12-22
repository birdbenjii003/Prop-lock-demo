import unittest,runpy
from pathlib import Path
root=Path(__file__).resolve().parents[1]
m=runpy.run_path(str(root/"scripts/prop-lock-ncaaf-gamebook-expansion.py"))
fixture=runpy.run_path(str(root/"tests/prop-lock-ncaaf-gamebook-turnovers.test.py"))["fixture"]
class Test(unittest.TestCase):
    def test_single_page(self):
        self.assertEqual(len(m["extract"](fixture(),m["BASE"]["SAMPLES"][0])["rows"]),2)
    def test_continuation(self):
        p=fixture();lines=p[3].splitlines();cut=next(i for i,x in enumerate(lines) if x=="WISCONSIN")
        p[3]="\n".join(lines[:cut])+"\nPOWERED BY genius sports"
        p.append("Defensive Statistics report\nSep 14, 2024\n"+"\n".join(lines[cut:]))
        self.assertEqual(len(m["extract"](p,m["BASE"]["SAMPLES"][0])["rows"]),2)
    def test_missing_second_team(self):
        p=fixture();p[3]=p[3].split("WISCONSIN")[0]
        with self.assertRaises(ValueError):m["extract"](p,m["BASE"]["SAMPLES"][0])
if __name__=="__main__":unittest.main()
