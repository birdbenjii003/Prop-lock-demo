# Pre-calibration readiness — zero paid requests

- Weather: nine additional outdoor stadium identities were reviewed from the retained NFL week 16 snapshot; geographic coordinates were independently reviewed and rounded for the NWS. Exact ESPN venue ID, name, city, region and open exposure are mandatory. Unknown or retractable roofs are withheld. New venues have offline contract coverage, not current live forecast confirmation. MLB parks and remaining football venues need a reviewed registry.
- College personnel: [SEC official reports](https://www.secsports.com/reports) and [ACC official reports](https://admin.theacc.com/sports/2025/8/28/availability-reporting.aspx) cover conference contests in football and basketball. [Big Ten policy](https://admin.bigten.org/news/2026/8/28/big-ten-announces-changes-to-football-availability-reporting-process.aspx) covers conference football. These are public source candidates, not normalized game-specific integrations; do not extend their policy to nonconference or bowl games, assume missing reports imply availability, or infer confirmed starters. No paid subscription.
- NBA continuity: recover the exact previous approved normalized archive, then run `node scripts/prop-lock-nba-offline-continuity.cjs /private/prior.json /private/candidate.json /private/candidate-proof.json`. Both archives must match their respective proofs; every prior row must be unchanged after canonical ordering. New rows in old games and backfills are separately withheld. This is comparison evidence only, not promotion approval. Without the previous archive the historical gate remains blocked.
- Runtime: the private server remains loopback-only. Explicitly set `PROP_LOCK_GAME_DAY_ENABLED=true`, `PROP_LOCK_SCHEDULE_AUTO_REFRESH=true` and optionally `PROP_LOCK_SCHEDULE_REFRESH_MINUTES=15` and `PROP_LOCK_SCHEDULE_REFRESH_SPORTS=NFL,NBA,MLB,NHL,NCAAB,NCAAF`. The opt-in scheduler starts with the server and stops when it closes; only the existing cached public scoreboard is refreshed. No market calls, weather or personnel polling. Use an authorized persistent private host and verified archive paths; no paid hosting or external exposure is provisioned. Calibration is not started.

## Retained NFL venue completeness review (2026-12-29)

The pinned completed-week snapshot contains 30 distinct venue IDs: 20 reviewed open-field stadiums, nine source-reported indoor venues, and SoFi (source-reported outdoor but independently confirmed fixed covered roof). The registry contains 22 outdoor coordinates including the original two bowl venues. New Highmark is a distinct 2026 facility; old Nissan and EverBank are date-limited during construction/relocation. Exact event tuple still required; no claim that all venues have been live-forecast tested. MLB and unreviewed college venues remain withheld rather than using city coordinates.

## NBA recovery and runtime archive admission

The Dec 28 baseline run `52292690270` has no downloadable workflow artifact; its normalization output was deliberately erased. A checksum cannot restore the missing bytes. If the original normalized archive or all four original CSVs are available privately, use one of the following on an authorized private host (not a GitHub runner):

```sh
mkdir -m 700 "$HOME/.prop-lock-archives"
python3 scripts/recover-nba-approved-private.py --prior /private/original-nba.json --out "$HOME/.prop-lock-archives/nba-approved.json"
# Or use --raw-dir /private/pinned-raw instead of --prior.
export NBA_PRIVATE_RETAINED_FILE="$HOME/.prop-lock-archives/nba-approved.json"
```

The recovery command checks all original raw asset sizes/digests when reconstructing, reproduces the original normalized SHA-256 exactly, preserves the archive with private permissions, refuses overwrite or in-repo output, and does not fetch anything. A private runtime start now requires the approved normalized digest and will not silently use an unpinned NBA candidate or partial legacy file. Research validation of new candidates remains separate; no automatic promotion or calibration. If the old bytes cannot be found, establish a separately reviewed replacement baseline with an explicit continuity discontinuity; do not overwrite the old pin or claim row-by-row continuity. The original SHA-256 remains the authority until that review is approved.
