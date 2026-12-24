import runpy,unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).parents[1]/"scripts"/"prop-lock-ncaaf-public-roster-probe.py"))
scope={"games":[{"gameId":"1","home":"10","away":"20"}],"box":[{"gameId":"1","team":"10","playerId":"100"}],"official":[{"gameId":"1","team":"10","playerId":"100","role":"defense"}],"reports":[{"gameId":"1","listed":1}]}
row={"game_id":"1","season":"2025","athlete_id":"100","team_id":"10","starter":"TRUE","did_not_play":"FALSE","home_away":"home","jersey":"2"}
class Test(unittest.TestCase):
    def test_exact(self):
        q=M["audit"]([row],scope)
        self.assertEqual(q["witnesses"]["schoolListed"]["starterMatch"],1)
        self.assertEqual(q["headcountComparison"]["samePlayedHeadcount"],1)
        self.assertFalse(q["fullParticipationVerified"])
    def test_conflicts_remain_visible(self):
        q=M["audit"]([{**row,"starter":"FALSE","did_not_play":"TRUE"}],scope)
        self.assertEqual(q["witnesses"]["positiveBoxAction"]["explicitDNPConflict"],1)
        self.assertEqual(q["witnesses"]["schoolListed"]["starterConflict"],1)
    def test_duplicates_withheld(self):
        q=M["audit"]([row,row],scope)
        self.assertEqual(q["witnesses"]["schoolListed"]["unmatched"],1)
        self.assertEqual(q["invalid"]["DUPLICATE_GAME_TEAM_PLAYER"],1)
if __name__=="__main__":unittest.main()
