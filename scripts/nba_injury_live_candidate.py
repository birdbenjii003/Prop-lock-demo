"""Read-only diagnostic acquisition. Never publish injury status."""
import datetime as dt
import json
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from scripts.probe_nba_official_injury import BASE, LIMIT, NoRedirect, report_filename
from scripts.nba_injury_coordinates import extract_pdf

def main():
    now = dt.datetime.now(dt.timezone.utc)
    # Bounded fallback: four distinct quarter-hour slots, no stale reports.
    for offset in (0, 15, 30, 45):
        filename = report_filename(now - dt.timedelta(minutes=offset))
        try:
            with urllib.request.build_opener(NoRedirect).open(BASE + filename, timeout=20) as response:
                if response.headers.get_content_type() != "application/pdf":
                    raise ValueError("Unexpected content type")
                raw = response.read(LIMIT + 1)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                continue
            raise
        fetched = dt.datetime.now(dt.timezone.utc)
        if len(raw) > LIMIT or not raw.startswith(b"%PDF-"):
            raise ValueError("Invalid PDF")
        with tempfile.TemporaryDirectory() as directory:
            pdf = Path(directory) / "report.pdf"
            pdf.write_bytes(raw)
            layout = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, check=True, timeout=20).stdout
        if len(layout) > 2_000_000:
            raise ValueError("Oversized layout")
        candidate = extract_pdf(raw, filename, layout.decode("utf-8"))
        Path(sys.argv[1]).write_text(json.dumps({"candidate": candidate, "fetchedAt": fetched.isoformat(timespec="milliseconds").replace("+00:00", "Z")}), encoding="utf-8")
        return
    raise RuntimeError("No fresh official report found in four bounded slots")

if __name__ == "__main__":
    main()
