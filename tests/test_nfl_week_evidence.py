import csv
import datetime as dt
import importlib.util
import io
import unittest

spec = importlib.util.spec_from_file_location("evidence", "scripts/collect-nfl-week-evidence.py")
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)

def fixture():
    codes = sorted(evidence.TEAMS)
    buffer = io.StringIO()
    fields = ["season","game_type","week","espn","home_team","away_team","gameday","gametime"]
    writer = csv.DictWriter(buffer, fields)
    writer.writeheader()
    n = 0
    for r in range(17):
        for i in range(16):
            n += 1
            week = r+1 if r < 16 else 17+i//8
            date = dt.date(2026,9,6)+dt.timedelta(days=7*(week-1))
            writer.writerow(dict(season=2026,game_type="REG",week=week,espn=n,home_team=codes[i],away_team=codes[-i-1],gameday=date.isoformat(),gametime="13:00"))
        codes = [codes[0], codes[-1], *codes[1:-1]]
    return buffer.getvalue()

def snapshot(manifest, week):
    games = [g for g in manifest["games"] if g["week"] == week]
    return dict(schemaVersion=1,sport="NFL",type="schedule",source="ESPN",verification="unverified",scope="provider_explicit_week_scoreboard",fetchedAt="2027-01-20T01:00:00Z",count=len(games),events=[dict(id=g["id"],kickoff=g["kickoff"],state="post",completed=True,statusName="STATUS_FINAL",teams=[dict(homeAway="home",abbreviation=g["home"]),dict(homeAway="away",abbreviation=g["away"])]) for g in games])

class WeekTest(unittest.TestCase):
    def setUp(self):
        self.manifest=evidence.calendar(fixture(),2026,"2027-01-20T01:00:00Z")
        self.snap=snapshot(self.manifest,17)

    def test_full_manifest_and_bye_week(self):
        self.assertEqual(len(self.manifest["games"]),272)
        self.assertEqual(self.snap["count"],8)
        self.assertEqual(evidence.completed_week(self.snap,self.manifest,17)["events"][0]["week"],17)

    def test_missing_game_or_nonfinal_is_not_a_bye(self):
        self.snap["events"].pop()
        self.snap["count"]-=1
        with self.assertRaisesRegex(ValueError,"incomplete"):
            evidence.completed_week(self.snap,self.manifest,17)
        self.snap=snapshot(self.manifest,17)
        self.snap["events"][0]["statusName"]="STATUS_CANCELED"
        with self.assertRaisesRegex(ValueError,"nonfinal"):
            evidence.completed_week(self.snap,self.manifest,17)

    def test_wrong_week_or_kickoff_not_accepted(self):
        self.snap["events"][0]["week"]=16
        with self.assertRaisesRegex(ValueError,"calendar conflict"):
            evidence.completed_week(self.snap,self.manifest,17)
        self.snap=snapshot(self.manifest,17)
        self.snap["events"][0]["kickoff"]="2027-01-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError,"kickoff conflict"):
            evidence.completed_week(self.snap,self.manifest,17)

    def test_incomplete_calendar_and_immutable_archive(self):
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            evidence.calendar("\n".join(fixture().splitlines()[:-1]),2026,"2027-01-20T01:00:00Z")
        empty={"schemaVersion":1,"weeks":{}}
        a=evidence.retain(empty,self.snap,self.manifest,17)
        self.assertFalse(empty["weeks"])
        newer=dict(self.snap,fetchedAt="2027-01-21T01:00:00Z")
        self.assertEqual(evidence.retain(a,newer,self.manifest,17),a)
        self.assertEqual(a["weeks"]["2026-17"]["fetchedAt"],self.snap["fetchedAt"])

if __name__=="__main__":
    unittest.main()
