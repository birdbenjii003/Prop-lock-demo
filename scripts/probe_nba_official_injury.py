"""Diagnostic only: never publish or treat extracted text as validated player status."""
import datetime as dt
import hashlib
import json
import re
import subprocess
import tempfile
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

BASE = "https://ak-static.cms.nba.com/referee/injury/"
LIMIT = 5_000_000
SAMPLE = "Injury-Report_2026-12-01_04_30AM.pdf"

def report_filename(now):
    local = now.astimezone(ZoneInfo("America/New_York"))
    slot = local.replace(minute=local.minute // 15 * 15, second=0, microsecond=0)
    return f"Injury-Report_{slot:%Y-%m-%d_%I_%M%p}.pdf"

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def inspect_pdf(raw, filename):
    if not raw.startswith(b"%PDF-") or len(raw) > LIMIT:
        raise ValueError("Invalid or oversized PDF")
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "report.pdf"
        path.write_bytes(raw)
        result = subprocess.run(["pdftotext", "-layout", str(path), "-"],
                                capture_output=True, check=True, timeout=20)
        if len(result.stdout) > 2_000_000:
            raise ValueError("Extracted text exceeds limit")
        layout = result.stdout.decode("utf-8", errors="strict")
    return inspect_layout(layout, filename, hashlib.sha256(raw).hexdigest())

def inspect_layout(layout, filename, digest):
    pages = [p for p in layout.split("\f") if p.strip()]
    if not 1 <= len(pages) <= 50:
        raise ValueError("Unexpected page count")
    expected = dt.datetime.strptime(filename, "Injury-Report_%Y-%m-%d_%I_%M%p.pdf")
    headings = re.findall(r"Injury Report:\s*(\d{2}/\d{2}/\d{2}\s+\d{1,2}:\d{2}\s+[AP]M)", layout)
    if len(headings) != len(pages) or any(dt.datetime.strptime(h, "%m/%d/%y %I:%M %p") != expected for h in headings):
        raise ValueError("Report timestamp mismatch")
    for i, page in enumerate(pages, 1):
        if not re.search(rf"Page\s+{i}\s+of\s+{len(pages)}\b", page):
            raise ValueError("Page numbering mismatch")
    if not all(re.search(r"\b"+re.escape(c)+r"\b", pages[0]) for c in ("Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason")):
        raise ValueError("Unexpected report columns")
    matchup_markers = len(re.findall(r"\b[A-Z]{2,3}@[A-Z]{2,3}\b", layout))
    status_markers = len(re.findall(r"\b(?:Out|Doubtful|Questionable|Probable|Available)\b", layout))
    unsubmitted = layout.count("NOT YET SUBMITTED")
    if not matchup_markers or not (status_markers or unsubmitted):
        raise ValueError("No recognizable matchup or status markers")
    return {"filename": filename, "sha256": digest, "pages":len(pages),
            "matchup_markers":matchup_markers,"status_word_markers":status_markers,
            "unsubmitted_markers":unsubmitted,"status":"FORMAT_PROBE_ONLY"}

def probe(filename):
    if not re.fullmatch(r"Injury-Report_\d{4}-\d{2}-\d{2}_\d{2}_\d{2}[AP]M\.pdf", filename):
        raise ValueError("Unexpected filename")
    opener = urllib.request.build_opener(NoRedirect)
    with opener.open(BASE + filename, timeout=20) as response:
        if response.headers.get_content_type() != "application/pdf":
            raise ValueError("Unexpected content type")
        raw = response.read(LIMIT + 1)
    print(json.dumps(inspect_pdf(raw, filename)))

if __name__ == "__main__":
    # Fixed documented sample, not a claim of current injury availability.
    probe(SAMPLE)
    # At most one additional request for the current slot; no guessing/backfill loop.
    current = report_filename(dt.datetime.now(dt.timezone.utc))
    if current != SAMPLE:
        try:
            probe(current)
        except Exception as exc:
            print(json.dumps({"filename":current,"status":"CURRENT_SLOT_UNVERIFIED","error":type(exc).__name__}))
