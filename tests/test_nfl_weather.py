import datetime as dt
import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location("weather",Path(__file__).parents[1]/"scripts/collect-nfl-weather.py")
w=importlib.util.module_from_spec(spec);spec.loader.exec_module(w)
class Weather(unittest.TestCase):
    def test_venue(self):
        e={"venue":{"name":"Lambeau Field","indoor":False}}
        g={"stadiumName":"Lambeau Field","stadiumId":"GB","roof":"outdoors"}
        self.assertEqual(w.classify(e,g)[0],"OUTDOOR")
        self.assertEqual(w.classify(e,{**g,"roof":"closed"})[0],"VENUE_CONFLICT")
        self.assertEqual(w.classify(e,{**g,"stadiumName":"Highmark Stadium"})[0],"VENUE_UNRESOLVED")
        self.assertEqual(w.classify({"venue":{"name":"NRG Stadium"}},{"stadiumName":"Reliant Stadium","stadiumId":"HOU"})[0],"RETRACTABLE")
    def test_forecast(self):
        entry=w.REGISTRY["Lambeau Field"]
        now=dt.datetime(2026,12,20,16,tzinfo=w.UTC);kick=now+dt.timedelta(hours=2)
        payload={"latitude":entry["lat"],"longitude":entry["lon"],"utc_offset_seconds":0,"hourly_units":{"time":"unixtime","temperature_2m":"°F","wind_speed_10m":"mp/h","precipitation_probability":"%"},"hourly":{"time":[int(kick.timestamp())],"temperature_2m":[28],"wind_speed_10m":[10],"precipitation_probability":[35]}}
        self.assertEqual(w.forecast(payload,entry,kick,now)["windMph"],10)
        self.assertIsNone(w.forecast({**payload,"latitude":0},entry,kick,now))
        self.assertIsNone(w.forecast(payload,entry,kick+dt.timedelta(hours=3),now))
        payload["hourly"]["wind_speed_10m"]=[None]
        self.assertIsNone(w.forecast(payload,entry,kick,now))
