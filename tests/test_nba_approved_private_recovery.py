import importlib.util, json, pathlib, tempfile, unittest, types
s=importlib.util.spec_from_file_location("recover",pathlib.Path(__file__).resolve().parents[1]/"scripts/recover-nba-approved-private.py")
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)

class PrivateRecovery(unittest.TestCase):
    def test_preserve_only_exact_bytes_no_overwrite(self):
        raw=b'{"approved":true}'
        pin={"source":m.SOURCE,"normalizedSha256":m.digest(raw)}
        with tempfile.TemporaryDirectory() as tmp:
            dest=pathlib.Path(tmp)/"nba.json"
            self.assertEqual(m.preserve(raw,dest,pin),"APPROVED_ARCHIVE_RECOVERED")
            self.assertEqual(dest.read_bytes(),raw)
            self.assertEqual(dest.stat().st_mode & 0o777,0o600)
            self.assertEqual(m.preserve(raw,dest,pin),"APPROVED_ARCHIVE_ALREADY_PRESENT")
            dest.write_bytes(b"other")
            with self.assertRaisesRegex(ValueError,"DIGEST_MISMATCH"):m.preserve(raw,dest,pin)
            self.assertEqual(dest.read_bytes(),b"other")
            with self.assertRaisesRegex(ValueError,"DIGEST_MISMATCH"):m.preserve(b"bad",dest,pin)
            with self.assertRaisesRegex(ValueError,"PRIVATE_DESTINATION"):m.preserve(raw,pathlib.Path(tmp)/"inside.json",pin,repo=pathlib.Path(tmp))

    def test_reconstruct_proves_all_four_source_assets_and_exact_normalized_archive(self):
        fake=types.SimpleNamespace(SOURCE="example/repo",TAGS={"box":"box","schedule":"schedule"},LICENSE="fixture license",POLICY="fixture policy")
        fake.normalize=lambda b,s,y:([{"playerId":"1","gameId":str(y)}],{"season":y,"rows":1})
        with tempfile.TemporaryDirectory() as tmp:
            d=pathlib.Path(tmp);assets={};manifest={};coverage=[];rows=[]
            for year in (2026,2027):
                manifest[str(year)]={}
                for k,prefix in (("box","player_box"),("schedule","nba_schedule")):
                    name=f"{prefix}_{year}.csv";raw=name.encode();(d/name).write_bytes(raw)
                    assets[name]={"size":len(raw),"sha256":m.digest(raw),"updatedAt":"2026-12-28T00:00:00Z"}
                    manifest[str(year)][k]={"url":f"https://github.com/{fake.SOURCE}/releases/download/{k}/{name}",**assets[name]}
                r,c=fake.normalize(None,None,year);rows.extend(r);coverage.append(c)
            result={"schemaVersion":1,"source":m.SOURCE,"attribution":fake.LICENSE,"policy":fake.POLICY,"assets":manifest,"coverage":coverage,"rows":rows}
            raw=json.dumps(result,separators=(",",":"),ensure_ascii=True,allow_nan=False).encode()
            pin={"source":m.SOURCE,"normalizedSha256":m.digest(raw),"assets":assets,"coverage":coverage}
            self.assertEqual(m.reconstruct(d,pin,fake),raw)
            with self.assertRaisesRegex(ValueError,"NORMALIZED_DIGEST_MISMATCH"):m.reconstruct(d,{**pin,"normalizedSha256":"a"*64},fake)
            (d/"player_box_2027.csv").write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError,"PINNED_RAW_ASSET_MISMATCH"):m.reconstruct(d,pin,fake)
