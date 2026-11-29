import unittest
from injury_impact import compare

P = "00-0031234"
T = "00-0035678"

def rows():
    return [dict(player_id=P, teammate_id=T, team="ATL", season=2025,
                 week=w, participation_verified=True, completed=True,
                 teammate_status="present" if w <= 5 else "inactive",
                 status_evidence_verified=True, carries=12 if w <= 5 else 19,
                 targets=2 if w <= 5 else 4, snaps=30 if w <= 5 else 45,
                 snap_share=.5 if w <= 5 else .75)
            for w in range(1,11)]

class InjuryImpactTests(unittest.TestCase):
    def run_compare(self, data, metric="carries", cutoff=(2026,1)):
        return compare(data,P,T,"ATL",metric,cutoff)

    def test_workload_difference(self):
        for metric, expected in (("carries",7),("targets",2),("snaps",15),("snap_share",.25)):
            result=self.run_compare(rows(),metric)
            self.assertAlmostEqual(result["difference"],expected)
            self.assertEqual(result["counts"],{"present":5,"inactive":5})
            self.assertFalse(result["causal_claim"])
            self.assertFalse(result["projection_enabled"])

    def test_insufficient_sample(self):
        result=self.run_compare(rows()[:-1])
        self.assertEqual(result["status"],"insufficient_sample")
        self.assertIsNone(result["difference"])

    def test_missing_absence_evidence(self):
        data=rows()
        data[-1]["status_evidence_verified"]=False
        self.assertEqual(self.run_compare(data)["excluded"],{"unverified_teammate_status":1})

    def test_missing_participation(self):
        data=rows()
        data[-1]["participation_verified"]=False
        self.assertEqual(self.run_compare(data)["excluded"],{"unverified_game":1})

    def test_duplicate(self):
        data=rows()
        result=self.run_compare(data+[dict(data[-1])])
        self.assertEqual(result["excluded"],{"duplicate_game":2})
        self.assertIsNone(result["difference"])

    def test_cutoff(self):
        result=self.run_compare(rows(),cutoff=(2025,10))
        self.assertEqual(result["excluded"],{"invalid_or_future_period":1})

    def test_invalid_metric_values(self):
        for value in (None,float("nan"),-1,101,True):
            data=rows()
            data[-1]["carries"]=value
            self.assertEqual(self.run_compare(data)["excluded"],{"missing_or_invalid_metric":1})

    def test_unknown_status(self):
        data=rows()
        data[-1]["teammate_status"]="questionable"
        self.assertEqual(self.run_compare(data)["excluded"],{"unverified_teammate_status":1})

    def test_wrong_identity(self):
        data=rows()
        data[-1]["teammate_id"]="00-0039999"
        self.assertEqual(self.run_compare(data)["counts"]["inactive"],4)

    def test_uncertainty(self):
        data=rows()
        data[-1]["carries"]=24
        self.assertGreater(self.run_compare(data)["standard_error"],0)

if __name__ == "__main__":
    unittest.main()
