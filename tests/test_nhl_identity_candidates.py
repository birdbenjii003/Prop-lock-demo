import importlib.util,pathlib,unittest
P=pathlib.Path(__file__).resolve().parents[1]/"scripts/collect-nhl-identity-candidates.py"
S=importlib.util.spec_from_file_location("c",P);c=importlib.util.module_from_spec(S);S.loader.exec_module(c)
def er(rows):return {"team":{"id":"1"},"athletes":[{"items":rows}]}
def nr(rows):return {"forwards":rows,"defensemen":[],"goalies":[]}
def ep(id="7",birth="1999-01-01T00:00:00Z",name="Example Player"):return {"id":id,"dateOfBirth":birth,"displayName":name}
def np(id=8470000,birth="1999-01-01",first="Example"):return {"id":id,"birthDate":birth,"firstName":{"default":first},"lastName":{"default":"Player"}}
class Tests(unittest.TestCase):
 def test_exact_names_birth_date_and_namespaces(self):
  r,d=c.compare("1","20","BOS",er([ep()]),nr([np()]));self.assertEqual(d["matched"],1);self.assertEqual(r[0]["canonicalId"],"nhl:8470000");self.assertEqual(r[0]["providerId"],"7")
 def test_same_name_different_dob_and_duplicate_are_not_accepted(self):
  for e,n in [([ep(birth="1999-02-01")],[np()]),([ep(),ep(id="8")],[np()]),([ep()],[np(),np(id=8470001)]),([ep(birth=None)],[np()])]:
   self.assertEqual(c.compare("1","20","BOS",er(e),nr(n))[1]["matched"],0)
 def test_wrong_team_and_duplicate_team_codes(self):
  with self.assertRaisesRegex(ValueError,"TEAM_CONFLICT"):c.compare("2","20","BOS",er([ep()]),nr([np()]))
  e={"sports":[{"leagues":[{"teams":[{"team":{"id":"1","displayName":"Boston Bruins"}}]}]}]}
  n={"data":[{"id":20,"fullName":"Boston Bruins","triCode":"BOS"}]}
  self.assertEqual(c.directory(e,n),[("1","20","BOS")])
  n["data"].append({"id":21,"fullName":"Old Boston","triCode":"BOS"})
  self.assertEqual(c.directory(e,n),[])
 def test_only_explicit_franchise_aliases(self):
  self.assertEqual(c.team_name("Montréal Canadiens","MTL"),"montreal canadiens")
  self.assertEqual(c.team_name("Utah Hockey Club","UTA"),"utah hockey club")
  self.assertEqual(c.team_name("Utah Hockey Club","ARI"),"utah hockey club")
  self.assertNotEqual(c.team_name("Montréal Canadiens","ZZZ"),"montreal canadiens")
 def test_utah_current_id_not_old_franchise_id(self):
  e={"sports":[{"leagues":[{"teams":[{"team":{"id":"129764","displayName":"Utah Mammoth","abbreviation":"UTAH"}}]}]}]}
  n={"data":[{"id":59,"fullName":"Utah Hockey Club","triCode":"UTA","franchiseId":40},{"id":68,"fullName":"Utah Mammoth","triCode":"UTA","franchiseId":40}]}
  self.assertEqual(c.directory(e,n),[("129764","68","UTA")])
  n["data"][0]["franchiseId"]=999
  self.assertEqual(c.directory(e,n),[])
 def test_redirect_is_not_followed(self):
  with self.assertRaisesRegex(ValueError,"UNEXPECTED_REDIRECT"):c.NoRedirect().redirect_request(None,None,None,None,None,"https://example.invalid")
if __name__=="__main__":unittest.main()
