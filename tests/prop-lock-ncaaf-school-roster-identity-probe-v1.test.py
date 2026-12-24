import runpy,unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).parents[1]/"scripts"/"prop-lock-ncaaf-school-roster-identity-probe-v1.py"))
r={"team_id":"1","athlete_id":"123","jersey":"02","full_name":"José Test","athlete_display_name":"Jose Test"}
p={"team":"1","name":"Jose Test","jersey":"2","role":"defense"}
class Test(unittest.TestCase):
    def test_exact(self):
        q,x=M["match"]([p],[r],[],set());self.assertEqual(q["newDefensiveStarterIdentity"],1);self.assertEqual(x[0]["playerId"],"123")
    def test_wrong_jersey_and_duplicates(self):
        q,x=M["match"]([p],[{**r,"jersey":"3"}],[],set());self.assertEqual(x,[])
        q,x=M["match"]([p],[r,r],[],set());self.assertEqual(x,[])
    def test_role_conflict_visible(self):
        q,x=M["match"]([p],[r],[{"team":"1","playerId":"123","role":"substitute"}],set());self.assertEqual(q["knownRoleConflict"],1)
if __name__=="__main__":unittest.main()
