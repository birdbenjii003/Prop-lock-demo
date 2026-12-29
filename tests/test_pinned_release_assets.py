import hashlib,json,pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/"scripts"))
from pinned_release_assets import fetch_exact
SOURCE="example/data";TAGS={"box":"players","schedule":"schedule"};PREFIX={"box":"box","schedule":"schedule"}
def fixture():
 raw=b"source bytes";digest=hashlib.sha256(raw).hexdigest();expected={};meta={}
 for kind,tag in TAGS.items():
  assets=[]
  for y in (2026,2027):
   name=f"{PREFIX[kind]}_{y}.csv";expected[name]={"size":len(raw),"sha256":digest,"updatedAt":"2026-12-29T00:00:00Z"}
   assets.append({"name":name,"size":len(raw),"digest":"sha256:"+digest,"updated_at":expected[name]["updatedAt"],"browser_download_url":f"https://github.com/{SOURCE}/releases/download/{tag}/{name}"})
  meta[tag]={"tag_name":tag,"assets":assets}
 return raw,expected,meta
class Tests(unittest.TestCase):
 def test_metadata_all_checked_before_any_download(self):
  raw,pin,meta=fixture();calls=[]
  def get(url,limit,metadata):
   calls.append(metadata);return json.dumps(meta[url.rsplit("/",1)[-1]]).encode() if metadata else raw
  out,_=fetch_exact(SOURCE,TAGS,PREFIX,pin,get);self.assertEqual(calls,[True,True,False,False,False,False]);self.assertEqual(out[2027]["box"],raw)
 def test_changed_latest_release_stops_before_download(self):
  raw,pin,meta=fixture();calls=[];meta["schedule"]["assets"][1]["digest"]="sha256:"+"0"*64
  def get(url,limit,metadata):
   calls.append(metadata);return json.dumps(meta[url.rsplit("/",1)[-1]]).encode() if metadata else raw
  with self.assertRaisesRegex(ValueError,"METADATA_CHANGED"):fetch_exact(SOURCE,TAGS,PREFIX,pin,get)
  self.assertEqual(calls,[True,True])
 def test_changed_bytes_fail_closed(self):
  _,pin,meta=fixture()
  def get(url,limit,metadata):return json.dumps(meta[url.rsplit("/",1)[-1]]).encode() if metadata else b"wrong"
  with self.assertRaisesRegex(ValueError,"BYTES_CHANGED"):fetch_exact(SOURCE,TAGS,PREFIX,pin,get)
if __name__=="__main__":unittest.main()
