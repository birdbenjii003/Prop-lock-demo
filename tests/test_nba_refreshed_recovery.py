import copy, hashlib, importlib.util, json, pathlib, unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
def module(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result

r = module("recovery", "scripts/recover-nba-approved-private.py")
c = module("collector", "scripts/collect-nba-sdv-history.py")

class RefreshedRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.pin = {"source":r.SOURCE, "assets":{}, "coverage":[]}
        self.rows = []
        manifest = {}
        for season, end in [(2026,"2026-04-12"), (2027,"2026-12-26")]:
            self.rows.append({"playerId":str(season), "gameId":str(season), "date":end, "points":20})
            self.pin["coverage"].append({"season":season,"lastDate":end,"rows":1,"gamesWithRows":1})
            meta = {}
            for kind,prefix in [("box","player_box"), ("schedule","nba_schedule")]:
                name=f"{prefix}_{season}.csv"
                a={"size":25,"sha256":"1"*64,"updatedAt":"2026-12-27T00:00:00Z"}
                self.pin["assets"][name]=a
                meta[kind]={"url":f"https://github.com/{c.SOURCE}/releases/download/{c.TAGS[kind]}/{name}",**a}
            manifest[str(season)]=meta
        approved={"schemaVersion":1,"source":r.SOURCE,"attribution":c.LICENSE,"policy":c.POLICY,"assets":manifest,"coverage":self.pin["coverage"],"rows":self.rows}
        self.expected=json.dumps(approved,separators=(",",":"),ensure_ascii=True,allow_nan=False).encode()
        self.pin["normalizedSha256"]=hashlib.sha256(self.expected).hexdigest()
        self.current={"schemaVersion":1,"source":r.SOURCE,"rows":copy.deepcopy(self.rows)+[{"playerId":"123","gameId":"124","date":"2026-12-28","points":12}]}

    def test_append_only_recovers_original_bytes(self):
        self.assertEqual(r.reconstruct_refreshed(self.current,self.pin,c),self.expected)
    def test_historical_stat_change_rejected(self):
        self.current["rows"][0]["points"]=21
        with self.assertRaisesRegex(ValueError,"APPROVED_NORMALIZED_DIGEST_MISMATCH"):
            r.reconstruct_refreshed(self.current,self.pin,c)
    def test_missing_row_rejected(self):
        self.current["rows"].pop(0)
        with self.assertRaisesRegex(ValueError,"REFRESHED_PRIOR_COVERAGE_MISMATCH"):
            r.reconstruct_refreshed(self.current,self.pin,c)
    def test_source_mismatch_rejected(self):
        self.current["source"]="other"
        with self.assertRaisesRegex(ValueError,"REFRESHED_ARCHIVE_SCHEMA_INVALID"):
            r.reconstruct_refreshed(self.current,self.pin,c)

if __name__=="__main__":
    unittest.main()
