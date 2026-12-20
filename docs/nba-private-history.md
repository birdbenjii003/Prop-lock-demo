# NBA private historical research

The SportsDataverse ESPN NBA release compilation carries CC BY 4.0 attribution; upstream provider terms are independent. See https://github.com/sportsdataverse/sportsdataverse-data/blob/main/DATA-USE.md. Do not rehost source data, commit it, or publish it in Actions caches or artifacts. The workflow uses temporary files and prints aggregate diagnostics only.

For personal research, subject to underlying provider terms, use a protected directory outside the repository:

```sh
python scripts/collect-nba-sdv-history.py --out "$HOME/.prop-lock-private/nba.json"
NBA_PRIVATE_RETAINED_FILE="$HOME/.prop-lock-private/nba.json" node scripts/audit-nba-sdv-history.cjs
```

Refresh explicitly with `--refresh`. The collector checks release digests, completed regular-season schedules and player participation, and the offline Brain acceptance tests all 11 supported NBA categories. No live market lines, official probabilities, or calibration are supplied. No public NBA cache or paid storage is created; a private runtime must supply the archive path.
