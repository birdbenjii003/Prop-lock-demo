import importlib.util,io,zipfile,unittest,pathlib
spec=importlib.util.spec_from_file_location("collector",pathlib.Path(__file__).parents[1]/"scripts/collect-mlb-retrosheet.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def registry(records):
    b=io.BytesIO()
    with zipfile.ZipFile(b,"w") as z:
        for i in range(16):
            z.writestr(f"register-master/data/people-{i:x}.csv","key_retro,key_mlbam\n"+("\n".join(records)+"\n" if i==0 else ""))
    return b.getvalue()
class Retrosheet(unittest.TestCase):
    def test_exact_identifiers(self):
        self.assertEqual(m.register(registry(["a,123","b,456","c,456","d,789","d,790"]),{"a","b","c","d"}),{"a":123})
    def test_strict_counts(self):
        self.assertEqual(m.integer("0"),0)
        for x in ["","1.5","-1","501",None]:
            with self.assertRaises(ValueError):m.integer(x)
    def test_documented_pitching_order(self):
        self.assertEqual(m.pitcher_role("1","1"),"STARTER")
        self.assertEqual(m.pitcher_role("2",""),"RELIEVER")
        self.assertEqual(m.pitcher_role("3","0"),"RELIEVER")
        with self.assertRaises(ValueError):m.pitcher_role("2","1")
        with self.assertRaises(ValueError):m.pitcher_role("0","")
    def test_strict_archive(self):
        b=io.BytesIO()
        with zipfile.ZipFile(b,"w") as z:z.writestr("batting.csv","a\n1\n");z.writestr("2026batting.csv","a\n2\n")
        with zipfile.ZipFile(b) as z:
            with self.assertRaises(ValueError):m.member(z,"batting.csv")
