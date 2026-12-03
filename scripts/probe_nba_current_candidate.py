"""Private CI candidate acquisition; no publication or persisted report."""
import datetime as dt
import json
import subprocess
import tempfile
import urllib.request
import urllib.error
from pathlib import Path
from zoneinfo import ZoneInfo
from scripts.probe_nba_official_injury import BASE, LIMIT, NoRedirect, report_filename
from scripts.nba_injury_coordinates import extract_pdf

def acquire(now):
    opener = urllib.request.build_opener(NoRedirect)
    # Only slots within the existing one-hour freshness window.
    for offset in (0,15,30,45):
        filename = report_filename(now-dt.timedelta(minutes=offset))
        stamp = dt.datetime.strptime(filename,"Injury-Report_%Y-%m-%d_%I_%M%p.pdf")
        # Avoid ambiguous autumn DST hour rather than guessing its fold.
        zone=ZoneInfo("America/New_York")
        local=stamp.replace(tzinfo=zone)
        if local.utcoffset()!=local.replace(fold=1).utcoffset():
            continue
        reported=local.astimezone(dt.timezone.utc)
        if not dt.timedelta(0)<=now-reported<=dt.timedelta(hours=1):
            continue
        try:
            with opener.open(BASE+filename,timeout=12) as response:
                if response.headers.get_content_type()!="application/pdf":
                    raise ValueError("Unexpected current report content type")
                raw=response.read(LIMIT+1)
        except urllib.error.HTTPError as error:
            if error.code==404:
                continue
            raise
        fetched=dt.datetime.now(dt.timezone.utc)
        if len(raw)>LIMIT or not raw.startswith(b"%PDF-"):
            raise ValueError("Invalid current PDF")
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/"report.pdf"
            path.write_bytes(raw)
            layout=subprocess.run(["pdftotext","-layout",str(path),"-"],capture_output=True,check=True,timeout=20).stdout
        if len(layout)>2_000_000:
            raise ValueError("Oversized current layout")
        result=extract_pdf(raw,filename,layout.decode("utf-8"))
        result.update(sourceUrl=BASE+filename,reportedAt=reported.isoformat().replace("+00:00","Z"),fetchedAt=fetched.isoformat().replace("+00:00","Z"))
        return result
    raise ValueError("NO_FRESH_OFFICIAL_REPORT")

if __name__=="__main__":
    import sys
    result=acquire(dt.datetime.now(dt.timezone.utc))
    Path(sys.argv[1]).write_text(json.dumps(result),encoding="utf-8")
    print("CURRENT_CANDIDATE_EXTRACTED",len(result["groups"]),flush=True)
