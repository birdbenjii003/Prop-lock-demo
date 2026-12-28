import importlib.util
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("watch", ROOT / "scripts/prop-lock-source-refresh-watch.py")
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)


class WatchTests(unittest.TestCase):
    def setUp(self):
        self.m = json.loads(watch.MANIFEST.read_text())
        self.calls = []
        self.releases = {}
        for a in self.m["targets"]:
            key = (a["repo"], a["tag"])
            release = self.releases.setdefault(key, {"tag_name": a["tag"], "draft": False, "assets": []})
            release["assets"].append({
                "name": a["name"], "digest": "sha256:" + (a["sha256"] or "a" * 64),
                "size": a["size"] or 100, "state": "uploaded",
                "browser_download_url": f"https://github.com/{a['repo']}/releases/download/{a['tag']}/{a['name']}"})

    def fetch(self, repo, tag):
        self.calls.append((repo, tag))
        return self.releases[(repo, tag)]

    def test_clean(self):
        r = watch.monitor(self.m, self.fetch)
        self.assertEqual(len(self.calls), 13)
        self.assertEqual(len(set(self.calls)), 13)
        self.assertEqual(r["sports"], {"NFL": "PIN_UNCHANGED", "NBA": "PIN_UNCHANGED",
                                     "NHL": "PIN_UNCHANGED", "NCAAF": "PIN_UNCHANGED",
                                     "NCAAB": "PIN_UNCHANGED", "MLB": "SEASONAL_ARCHIVE"})
        self.assertEqual((r["paidRequests"], r["rawDownloads"], r["promotionAllowed"]), (0, 0, False))

    def test_missing_nba_baseline(self):
        for a in self.m["targets"]:
            if a["sport"] == "NBA":
                a["sha256"] = a["size"] = None
        self.assertEqual(watch.monitor(self.m, self.fetch)["sports"]["NBA"], "BASELINE_REQUIRED")

    def test_candidate_routing(self):
        clean = watch.monitor(self.m, self.fetch)
        self.assertEqual(watch.candidate_routes(clean), {"nfl_candidate": "false", "nhl_candidate": "false", "ncaab_candidate": "false"})
        clean["sports"].update({"NFL":"SOURCE_UPDATE_AVAILABLE","NHL":"SOURCE_UNAVAILABLE",
                                "NCAAB":"SOURCE_UPDATE_AVAILABLE","NBA":"SOURCE_UPDATE_AVAILABLE",
                                "NCAAF":"SOURCE_UPDATE_AVAILABLE","MLB":"SOURCE_UPDATE_AVAILABLE"})
        self.assertEqual(watch.candidate_routes(clean), {"nfl_candidate":"true","nhl_candidate":"false","ncaab_candidate":"true"})

    def test_change(self):
        self.releases[self.calls_key()]["assets"][0]["digest"] = "sha256:" + "b" * 64
        r = watch.monitor(self.m, self.fetch)
        self.assertEqual(r["sports"]["NFL"], "SOURCE_UPDATE_AVAILABLE")
        self.assertFalse(r["promotionAllowed"])

    def calls_key(self):
        a = self.m["targets"][0]
        return a["repo"], a["tag"]

    def test_untrusted_metadata(self):
        v = self.releases[self.calls_key()]["assets"][0]
        for k, bad in (("digest", None), ("size", v["size"] + 1),
                       ("browser_download_url", "https://example.org/other"), ("state", "new")):
            old = v[k]
            v[k] = bad
            with self.subTest(k=k):
                self.assertEqual(watch.monitor(self.m, self.fetch)["sports"]["NFL"], "SOURCE_UNAVAILABLE")
            v[k] = old
        self.releases[self.calls_key()]["assets"].append(v.copy())
        self.assertEqual(watch.monitor(self.m, self.fetch)["sports"]["NFL"], "SOURCE_UNAVAILABLE")

    def test_rate_limit(self):
        def blocked(repo, tag):
            self.calls.append((repo, tag))
            raise watch.StopRequests("HTTP_429")
        r = watch.monitor(self.m, blocked)
        self.assertEqual(r["requests"], 1)
        self.assertEqual(len(self.calls), 1)
        self.assertTrue(all(v == "SOURCE_UNAVAILABLE" for k, v in r["sports"].items() if k != "MLB"))

    def test_reject_malicious_manifest(self):
        self.m["targets"][0]["repo"] = "attacker/repo"
        with self.assertRaises(ValueError):
            watch.monitor(self.m, self.fetch)
        self.assertEqual(self.calls, [])

    def test_reject_missing_target(self):
        self.m["targets"].pop()
        with self.assertRaises(ValueError):
            watch.monitor(self.m, self.fetch)

    def test_pin_consistency(self):
        for sport, path in self.m["baselineEvidence"].items():
            if not path.startswith("data/"):
                continue
            pin = json.loads((ROOT / path).read_text())
            assets = pin.get("assets", pin.get("sourceAssets"))
            if isinstance(assets, list):
                assets = {a["name"]: a for a in assets}
            for a in self.m["targets"]:
                if a["sport"] == sport:
                    self.assertEqual((a["sha256"], a["size"]), (assets[a["name"]]["sha256"], assets[a["name"]]["size"]))


if __name__ == "__main__":
    unittest.main()
