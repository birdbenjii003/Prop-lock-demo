import unittest
import runpy
from pathlib import Path
m=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/prop-lock-ncaaf-school-participation.py"))
def fixture():
    rows=lambda a:"<tr>"+"".join("<td>"+x+"</td>" for x in a)+"</tr>"
    table=lambda a:"<table>"+"".join(rows(r) for r in a)+"</table>"
    parts=["11/15/2025",table([["Team","1","Total"],["Alabama","21","21"],["Oklahoma","23","23"]]),"<h2>Starters</h2>"]
    for role in ("Offense","Defense"):
        for team in ("Alabama","Oklahoma"):
            parts.append('<img alt="'+team+'">'+role)
            parts.append(table([["#","Player","Pos."]]+[[str(i),role+", Player"+str(i),"DB"] for i in range(11)]))
    parts.append("<h2>Player Participation</h2>")
    for team in ("Alabama","Oklahoma"):
        parts.append('<img alt="'+team+'">'+table([["#","Player"],["99","Sub, Player"]]))
    return "".join(parts)
class Test(unittest.TestCase):
    def test_extract(self):
        r=m["extract"](fixture(),m["SAMPLES"][1]);self.assertEqual(len(r["participants"]),46)
    def test_rendered_final_score_block(self):
        raw=fixture().replace("11/15/2025","11/15/2025 Oklahoma 8-2 23 Final 21 Alabama 8-2").replace("<td>Team</td>","<td>Logo</td>")
        self.assertEqual(len(m["extract"](raw,m["SAMPLES"][1])["participants"]),46)
        with self.assertRaisesRegex(ValueError,"SCORE"):m["extract"](raw.replace("23 Final 21","23 Final 20"),m["SAMPLES"][1])
    def test_repeated_display_headers(self):
        raw=fixture().replace("<td>Pos.</td></tr>","<td>Pos.</td></tr><tr><td>#</td><td>Player</td><td>Pos.</td></tr><tr><td></td></tr>")
        self.assertEqual(len(m["extract"](raw,m["SAMPLES"][1])["participants"]),46)
    def test_partial_starter_records_not_manufactured(self):
        raw=fixture().replace("<tr><td>10</td><td>Offense, Player10</td><td>DB</td></tr>","",1)
        self.assertEqual(len(m["extract"](raw,m["SAMPLES"][1])["participants"]),45)
    def test_linked_name_drops_decoration_not_name(self):
        raw=fixture().replace("Offense, Player0",'<img alt="Player thumbnail"><a>Offense, Player0</a><span>View biography</span>')
        result=m["extract"](raw,m["SAMPLES"][1])
        self.assertEqual(result["sourceFormatting"]["decoratedNameCells"],2)
        self.assertEqual(sum(p["name"]=="Player0 Offense" for p in result["participants"]),2)
    def test_wrong_score(self):
        with self.assertRaisesRegex(ValueError,"SCORE"):m["extract"](fixture().replace("23","24"),m["SAMPLES"][1])
    def test_incomplete(self):
        with self.assertRaisesRegex(ValueError,"SECTIONS"):m["extract"](fixture().split("<h2>Player Participation</h2>")[0],m["SAMPLES"][1])
if __name__=="__main__":unittest.main()
