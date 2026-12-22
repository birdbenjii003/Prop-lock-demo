import unittest,runpy
from pathlib import Path
root=Path(__file__).resolve().parents[1]
m=runpy.run_path(str(root/"scripts/prop-lock-ncaaf-gamebook-expansion-stage6.py"))
fixture=runpy.run_path(str(root/"tests/prop-lock-ncaaf-gamebook-turnovers.test.py"))["fixture"]
sample=m["M"]["BASE"]["SAMPLES"][0]
class T(unittest.TestCase):
    def test_cover_and_normal(self):
        for pages in (fixture(),["FINAL SCORE\nCover"]+fixture()):
            self.assertEqual(len(m["extract"](pages,sample)["rows"]),2)
    def test_conflict_not_bypassed(self):
        pages=fixture();pages[0]=pages[0].replace("42","40")
        with self.assertRaisesRegex(ValueError,"GAMEBOOK_SCORE_CONFLICT"):m["extract"](["cover"]+pages,sample)
    def test_multiple_score_pages(self):
        p=fixture()
        with self.assertRaisesRegex(ValueError,"SCORE_PAGE_AMBIGUOUS"):m["extract"]([p[0]]+p,sample)
    def test_foreign_source(self):
        with self.assertRaisesRegex(ValueError,"NON_SCHOOL_URL"):m["collect"]([{"url":"https://example.com/file.pdf"}])
if __name__=="__main__":unittest.main()
