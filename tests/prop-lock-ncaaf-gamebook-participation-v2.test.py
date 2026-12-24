import runpy, unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).parents[1]/"scripts"/"prop-lock-ncaaf-gamebook-participation-v2.py"))
sample={"date":"2024-09-07","displayDate":"Sep 07, 2024","teams":{"Alpha":"1","Beta":"2"},"scores":{"Alpha":21,"Beta":7}}
def make():
    a=["Alpha","23-Substitute, Alpha","Beta","24-Substitute, Beta"]
    for role in ["OFFENSE","DEFENSE"]:
        for team in ["Alpha","Beta"]:
            if role=="OFFENSE":a.append(team)
            a.append("Pos ## "+role)
            a.extend(f"DB {i+1} Last{i}, {team}{role}" for i in range(11))
    a.extend(["Participation report","Sep 07, 2024"])
    return "\n".join(a)
class Test(unittest.TestCase):
    def test_explicit_complete_list(self):
        q=M["parse_participation"]([make()],sample)
        self.assertTrue(q["substitutesComplete"])
        self.assertEqual(len(q["participants"]),46)
        self.assertEqual(sum(r["role"]=="defense" for r in q["participants"]),22)
    def test_missing_starter_rejected(self):
        with self.assertRaisesRegex(ValueError,"STARTER_COUNT"):M["parse_participation"]([make().replace("DB 1 Last0, AlphaDEFENSE\n","")],sample)
    def test_substitute_missing_not_complete(self):
        q=M["parse_participation"]([make().replace("24-Substitute, Beta","unverified")],sample)
        self.assertFalse(q["substitutesComplete"])
        self.assertEqual(len(q["participants"]),44)
    def test_ranked_team(self):
        self.assertEqual(M["team_label"]("#4/#6 Alpha",sample),"1")
        self.assertIsNone(M["team_label"]("#4/#6 Unrelated",sample))
    def test_layout_explicit_columns(self):
        headers=["Participation report","Sep 07, 2024","Alpha"+" "*55+"Beta"]
        for role in ["OFFENSE","DEFENSE"]:
            headers.append(("Pos ## "+role).ljust(60)+"Pos ## "+role)
            headers.extend((f"DB {i+1} Last{i}, Alpha{role}").ljust(55)+f"DB {i+1} Last{i}, Beta{role}" for i in range(11))
        q=M["parse_layout_participation"](["\n".join(headers)],[],sample)
        self.assertEqual(len(q["participants"]),44)
        self.assertFalse(q["substitutesComplete"])
    def test_score_proof(self):
        q="SCORE BY QUARTERS\nAlpha 7 7 0 7 21\nBeta 0 7 0 0 7\nSep 07, 2024"
        self.assertEqual(M["score_proof"]([q],sample),{"1":21,"2":7})
        with self.assertRaisesRegex(ValueError,"SCORE_CONFLICT"):M["score_proof"]([q.replace("7 7 0 7 21","7 7 0 7 20")],sample)
if __name__=="__main__":unittest.main()
