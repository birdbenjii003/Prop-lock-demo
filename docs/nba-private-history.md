# NBA private historical research

The SportsDataverse ESPN NBA release compilation carries CC BY 4.0 attribution; upstream provider terms are independent. See https://github.com/sportsdataverse/sportsdataverse-data/blob/main/DATA-USE.md. Do not rehost source data, commit it, or publish it in Actions caches or artifacts. The workflow uses temporary files and prints aggregate diagnostics only.

For personal research, subject to underlying provider terms, use a protected directory outside the repository:

```sh
python scripts/collect-nba-sdv-history.py --out "$HOME/.prop-lock-private/nba.json"
NBA_PRIVATE_RETAINED_FILE="$HOME/.prop-lock-private/nba.json" node scripts/audit-nba-sdv-history.cjs
```

Refresh explicitly with `--refresh`. The collector checks release digests, completed regular-season schedules and player participation, and the offline Brain acceptance tests all 11 supported NBA categories. No live market lines, official probabilities, or calibration are supplied. No public NBA cache or paid storage is created; a private runtime must supply the archive path.

## Approved archive continuity

The runtime admits only the previously approved normalized digest. A newer
source release is not automatically equivalent. In a protected directory,
attempt recovery from the newer archive without another download:

```sh
mkdir -m 700 -p "$HOME/.prop-lock-private"
python scripts/recover-nba-approved-private.py --refreshed "$HOME/.prop-lock-private/nba.json" --out "$HOME/.prop-lock-private/nba-approved.json"
```

An exact match proves the original normalized bytes were recreated; otherwise
the previous pin remains unchanged. Do not overwrite or delete the prior
approved archive. The 2026-12-29 bounded probe recovered the prior coverage
counts but not its normalized digest. A separate newer snapshot passed the
11-category, 33-method report and 3-selection parity audit; its aggregate
evidence is in `data/nba/current-private-20261229-candidate.json`. The
temporary runner bytes were not retained. This is not an approved replacement
baseline, not calibrated, and not proof of historical row equality. Retain a
private copy before an eventual reviewed promotion. Source probing is manual
only; routine PR tests are offline.
