import unittest
from injury_matchup_context import contexts, compare_context

class ContextTests(unittest.TestCase):
    def schedule(self):
        result={}
        for w in range(1,7):
            g=dict(game_id=f"g{w}",home_team="ATL",away_team="BUF",home_score=str(w*3),away_score="10",location="Home")
            result[("ATL",str(w))]=[(g,"BUF")]
            result[("BUF",str(w))]=[(g,"ATL")]
        return result
    def test_prior_only(self):
        s=self.schedule()
        c=contexts(s)
        self.assertNotIn(("ATL","3"),c)
        self.assertEqual(c[("ATL","4")],(6,"home"))
        s[("ATL","4")][0][0]["home_score"]="99"
        self.assertEqual(contexts(s)[("ATL","4")],(6,"home"))
    def test_duplicate_game(self):
        s=self.schedule()
        s[("BUF","2")]*=2
        self.assertNotIn(("ATL","4"),contexts(s))
    def test_neutral(self):
        s=self.schedule()
        s[("ATL","4")][0][0]["location"]="Neutral"
        self.assertEqual(contexts(s)[("ATL","4")][1],"neutral")
    def fixture(self):
        p=list(map(str,range(1,6)))
        a=list(map(str,range(6,11)))
        obs={w:{"targets":2 if w in p else 5} for w in p+a}
        ctx={("ATL",w):(20,"home") for w in p+a}
        return obs,p,a,ctx
    def test_matched_difference(self):
        o,p,a,c=self.fixture()
        r=compare_context(o,p,a,"targets","ATL",c)
        self.assertEqual(r["matched_n"],5)
        self.assertEqual(r["difference"],3)
        self.assertFalse(r["projection_enabled"])
    def test_no_reuse(self):
        o,p,a,c=self.fixture()
        r=compare_context(o,p,a[:1],"targets","ATL",c)
        self.assertEqual(r["matched_n"],1)
        self.assertIsNone(r["difference"])
    def test_venue_mismatch(self):
        o,p,a,c=self.fixture()
        c[("ATL",a[0])]=(20,"away")
        self.assertEqual(compare_context(o,p,a,"targets","ATL",c)["matched_n"],4)
    def test_strength_mismatch(self):
        o,p,a,c=self.fixture()
        c[("ATL",a[0])]=(26,"home")
        self.assertEqual(compare_context(o,p,a,"targets","ATL",c)["matched_n"],4)
    def test_missing_metric(self):
        o,p,a,c=self.fixture()
        o[a[0]]={}
        self.assertEqual(compare_context(o,p,a,"targets","ATL",c)["matched_n"],4)

if __name__=="__main__":
    unittest.main()
