#!/usr/bin/env python3
"""Bounded public NHL/ESPN roster comparison; private proposals only, not approval."""
import argparse
import datetime as dt
import json
import os
import pathlib
import re
import stat
import unicodedata
import urllib.request
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parents[1]
ESPN = "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/teams"
NHL = "https://api.nhle.com/stats/rest/en/team"
ROSTER = "https://api-web.nhle.com/v1/roster/"
ID = re.compile(r"^[1-9][0-9]{0,11}$")
CODE = re.compile(r"^[A-Z]{3}$")

def ident(x):
    if isinstance(x, bool) or not isinstance(x, (str,int)) or not ID.fullmatch(str(x)):
        raise ValueError("INVALID_ID")
    return str(x)

def name(x):
    if not isinstance(x,str) or not x or len(x)>160 or x.strip()!=x or any(ord(c)<32 for c in x):
        raise ValueError("INVALID_NAME")
    return unicodedata.normalize("NFC",x).casefold()

def dob(x):
    if not isinstance(x,str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?",x):
        raise ValueError("INVALID_DOB")
    if len(x)>10: dt.datetime.fromisoformat(x.replace("Z","+00:00"))
    return dt.date.fromisoformat(x[:10]).isoformat()

def team_name(label,code):
    n=name(label)
    # Only reviewed NHL franchise aliases, never general accent stripping or fuzzy names.
    if code=="MTL" and n in ("montréal canadiens","montreal canadiens"):
        return "montreal canadiens"
    return n

def directory(espn,nhl):
    e=espn["sports"][0]["leagues"][0]["teams"]
    n=nhl["data"]
    if not 1<=len(e)<=32 or not 1<=len(n)<=100:
        raise ValueError("TEAM_DIRECTORY_SCOPE")
    en=[(ident(t["team"]["id"]),team_name(t["team"]["displayName"],t["team"].get("abbreviation"))) for t in e]
    if len({ident(t["id"]) for t in n})!=len(n):raise ValueError("DUPLICATE_TEAM_ID")
    # NHL retains two distinct Utah team IDs for the same franchise and triCode.
    # The retired 59 is never mapped to current Mammoth 68. Exclude it from
    # current directory matching only when BOTH exact official records agree.
    def utah(t,i,label):
        return str(t.get("id"))==i and t.get("fullName")==label and t.get("triCode")=="UTA" and str(t.get("franchiseId"))=="40"
    if dt.date.today()>=dt.date(2025,5,7) and sum(utah(t,"59","Utah Hockey Club") for t in n)==1 and sum(utah(t,"68","Utah Mammoth") for t in n)==1:
        n=[t for t in n if not utah(t,"59","Utah Hockey Club")]
    nn=[(ident(t["id"]),team_name(t["fullName"],t["triCode"]),t["triCode"]) for t in n]
    if len({x[0] for x in en})!=len(en) or len({x[0] for x in nn})!=len(nn):
        raise ValueError("DUPLICATE_TEAM_ID")
    out=[]
    for eid,nm in en:
        matches=[(nid,code) for nid,nm2,code in nn if nm==nm2 and isinstance(code,str) and CODE.fullmatch(code)]
        if len(matches)==1 and sum(nm==x[1] for x in en)==1:
            nid,code=matches[0]
            if sum(code==x[2] for x in nn)!=1:
                continue
            out.append((eid,nid,code))
    return out

def indexed(rows, parse):
    valid=[]; withheld=0
    for row in rows:
        try: valid.append(parse(row))
        except (KeyError,TypeError,ValueError,AttributeError): withheld+=1
    ids=Counter(r[0] for r in valid); keys=Counter(r[1] for r in valid)
    return {r[1]:r for r in valid if ids[r[0]]==keys[r[1]]==1},withheld+sum(ids[r[0]]!=1 or keys[r[1]]!=1 for r in valid)

def current_season(today=None):
    today=today or dt.date.today()
    year=today.year if today.month>=7 else today.year-1
    return str(year)+str(year+1)

def compare(eid,nid,code,er,nr,season=None):
    season=season or current_season()
    # Official endpoint paths supply team scope. If ESPN echoes an ID it must agree.
    if er.get("team",{}).get("id") is not None and ident(er["team"]["id"])!=eid:
        raise ValueError("ESPN_ROSTER_TEAM_CONFLICT")
    erows=er["athletes"]
    if not isinstance(erows,list): raise ValueError("ESPN_ROSTER_SCHEMA")
    if erows and all(isinstance(x,dict) and isinstance(x.get("items"),list) for x in erows):
        erows=[p for g in erows for p in g["items"]]
    nrows=[p for k in ("forwards","defensemen","goalies") for p in nr[k]]
    if not 1<=len(erows)<=100 or not 1<=len(nrows)<=100:
        raise ValueError("ROSTER_SCOPE")
    def eparse(r):
        if r.get("team",{}).get("id") is not None and ident(r["team"]["id"])!=eid: raise ValueError("PLAYER_TEAM_CONFLICT")
        label=r["displayName"]
        return ident(r["id"]),(name(label),dob(r["dateOfBirth"])),label
    def nparse(r):
        label=r["firstName"]["default"]+" "+r["lastName"]["default"]
        return ident(r["id"]),(name(label),dob(r["birthDate"])),label
    em,ew=indexed(erows,eparse); nm,nw=indexed(nrows,nparse)
    rows=[]
    for key in sorted(em.keys() & nm.keys()):
        a,b=em[key],nm[key]
        rows.append({"sport":"NHL","kind":"player","providerId":a[0],"canonicalId":"nhl:"+b[0],"name":b[2],"providerTeamId":eid,"nativeTeamId":nid,"evidence":"EXACT_NAME_AND_BIRTH_DATE_PAIRED_ROSTERS","providerEvidence":ESPN+"/"+eid+"/roster","canonicalEvidence":ROSTER+code+"/"+season})
    return rows,{"matched":len(rows),"espnOnly":len(em.keys()-nm.keys()),"nhlOnly":len(nm.keys()-em.keys()),"espnWithheld":ew,"nhlWithheld":nw}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):raise ValueError("UNEXPECTED_REDIRECT")

class Fetch:
    def __init__(self):
        self.requests=0
        self.opener=urllib.request.build_opener(NoRedirect())
    def get(self,url):
        if self.requests>=66:raise ValueError("REQUEST_LIMIT")
        self.requests+=1
        req=urllib.request.Request(url,headers={"User-Agent":"PropLock personal research validation/1.0","Accept":"application/json"})
        with self.opener.open(req,timeout=15) as response:
            if response.geturl()!=url:raise ValueError("UNEXPECTED_REDIRECT")
            raw=response.read(3_000_001)
        if len(raw)>3_000_000:raise ValueError("PUBLIC_RESPONSE_TOO_LARGE")
        return json.loads(raw)

def collect(fetch,selected=None):
    teams=directory(fetch.get(ESPN),fetch.get(NHL))
    if selected:
        teams=[t for t in teams if t[2] in selected]
        if {t[2] for t in teams}!=set(selected):raise ValueError("SELECTED_TEAM_IDENTITY_UNRESOLVED")
    proposals=[]; diagnostics=[]; season=current_season()
    for eid,nid,code in teams:
        rows,counts=compare(eid,nid,code,fetch.get(ESPN+"/"+eid+"/roster"),fetch.get(ROSTER+code+"/"+season),season)
        proposals.extend(rows)
        diagnostics.append({"team":code,**counts})
    # Trades, duplicate IDs or conflicting repeated identity: withhold all such rows globally.
    p=Counter(r["providerId"] for r in proposals); n=Counter(r["canonicalId"] for r in proposals)
    rows=[r for r in proposals if p[r["providerId"]]==n[r["canonicalId"]]==1]
    return {"schemaVersion":1,"status":"NHL_ROSTER_CANDIDATES_REVIEW_REQUIRED","sourceDate":dt.date.today().isoformat(),
            "source":"PAIRED_PUBLIC_ESPN_NHL_ROSTERS","rows":rows,
            "teamProposals":[{"sport":"NHL","kind":"team","providerId":eid,"canonicalId":nid,"code":code,"providerEvidence":ESPN,"canonicalEvidence":NHL} for eid,nid,code in teams],
            "diagnostics":{"teams":len(teams),"matched":len(rows),"globallyWithheld":len(proposals)-len(rows),"teamCoverage":diagnostics,"requests":fetch.requests,"paidRequests":0},"promotionAllowed":False,"playerIdentityVerified":False}

def directory_diagnostics(fetch):
    espn,nhl=fetch.get(ESPN),fetch.get(NHL)
    teams=directory(espn,nhl)
    matched={e for e,_,_ in teams}
    unmatched=[x["team"] for x in espn["sports"][0]["leagues"][0]["teams"] if ident(x["team"]["id"]) not in matched]
    native=[x for x in nhl["data"] if x.get("triCode") in ("MTL","UTA","UTAH") or any(w in name(x["fullName"]) for w in ("montreal","montréal","utah"))]
    return {"matchedTeams":len(teams),"unmatchedEspn":[{k:x.get(k) for k in ("id","displayName","abbreviation")} for x in unmatched],"nativeCandidates":[{k:x.get(k) for k in ("id","fullName","triCode","franchiseId")} for x in native],"requests":fetch.requests,"paidRequests":0}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--fetch-public",action="store_true",required=True)
    parser.add_argument("--teams",nargs="+",help="Explicit team native abbreviations; omit to compare all matched teams.")
    parser.add_argument("--out",type=pathlib.Path)
    parser.add_argument("--directory-only",action="store_true")
    a=parser.parse_args()
    if a.teams and (len(a.teams)>32 or len(set(a.teams))!=len(a.teams) or any(not CODE.fullmatch(t) for t in a.teams)):raise ValueError("TEAM_SCOPE")
    if a.directory_only:
        if a.out or a.teams:raise ValueError("DIRECTORY_ONLY_SCOPE")
        print("NHL_TEAM_DIRECTORY_DIAGNOSTICS",json.dumps(directory_diagnostics(Fetch()),ensure_ascii=False));return
    if not a.out:raise ValueError("PRIVATE_DESTINATION_REQUIRED")
    out=a.out.absolute()
    if out.parent.resolve().is_relative_to(ROOT.resolve()) or out.is_symlink():raise ValueError("PRIVATE_DESTINATION_REQUIRED")
    out.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    if stat.S_IMODE(out.parent.stat().st_mode)&0o077:raise ValueError("PRIVATE_DIRECTORY_PERMISSIONS_REQUIRED")
    if out.exists():raise ValueError("PRIVATE_DESTINATION_ALREADY_EXISTS")
    result=collect(Fetch(),a.teams)
    if not result["rows"]:raise ValueError("NO_CORROBORATED_ROSTER_CANDIDATES")
    with out.open("xb") as f:
        os.fchmod(f.fileno(),0o600)
        f.write(json.dumps(result,separators=(",",":"),ensure_ascii=False).encode())
    print("NHL_ROSTER_CANDIDATE_PROBE",json.dumps({"status":result["status"],**result["diagnostics"],"promotionAllowed":False}))
if __name__=="__main__":main()
