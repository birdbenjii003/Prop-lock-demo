# Final private pre-calibration readiness
Run from a complete repository checkout on the authorized **private host** after the retained sources are restored:

```sh
node --max-old-space-size=6144 scripts/prop-lock-final-readiness.cjs
```

The checker requires the exact approved NBA file and the approved NHL/NCAAB promotion directory; it refuses old fallback sources for all six sports. It runs the actual category/method parity audit once per sport, reports each missing or failing source independently, never starts calibration, does not acquire any data, and exits nonzero if historical readiness is blocked. Passing this history gate is not evidence of live identity, market settlement, or predictive performance.

## NHL candidate source
The bounded collector compares public ESPN team/roster data against the NHL team directory and explicitly season-scoped roster data. The NHL current-roster URL redirects to a season-specific endpoint; using that explicit season URL avoids a redirect and additional request. It requires a unique exact team name, exact case-insensitive Unicode player name, exact full birth date, and unique native/provider IDs across the selected teams. No paid sports API calls. One explicit two-team probe uses at most six public requests; a league-wide run has at most 66. No retry or ongoing poll is added.

```sh
mkdir -m 700 -p "$HOME/.prop-lock-private"
python3 scripts/collect-nhl-identity-candidates.py --fetch-public --teams BOS TOR --out "$HOME/.prop-lock-private/nhl-id-proposals.json"
```

Omit the team flags only when deliberately reviewing the full league. The output contains **proposals**, not operator-reviewed mappings. Review the pairs against the observed sources, withhold ambiguous or stale identities, then use the existing private ESPN crosswalk schema; do not feed the proposal document directly to the runtime. Fresh event name, team and player evidence remain required. No birth dates or raw provider payloads are persisted in the proposal.

## Remaining archive admission
Exact historical continuity cannot be recreated from a SHA-256 digest alone. If the original NBA and NCAAB sources cannot be restored, each validated replacement requires a consciously reviewed new baseline with an explicit historical discontinuity and exact private bytes retained. The original pins are not modified by this audit. Do not label newer candidates as approved until the private archive's exact bytes and source review are available.

The December 29 source-quality run 52585482428 found 734 unique name-and-birth-date candidates across 30 teams with 62 free public requests. A two-directory diagnostic (run 52586071995) isolated Montréal's exact accented spelling and the two different Utah team IDs: old Hockey Club 59 and current Mammoth 68 share franchise 40. The current directory may exclude the retired 59 only when both exact records are present; it never maps that historical ID to current Mammoth. The name changes are documented by the NHL: https://www.nhl.com/utah/news/smith-entertainment-group-officially-acquires-nhl-franchise and https://www.nhl.com/utah/news/utah-s-nhl-franchise-officially-named-the-utah-mammoth-release-5-7-25. Source candidates are not retained on public CI.

## Efficient archive recovery
Check release metadata without downloading large assets:
```sh
python3 scripts/collect-nba-pinned-candidate.py --metadata-only
python3 scripts/collect-ncaab-pinned-candidate.py --metadata-only
```
If the exact assets are still available, a private host can recreate the exact validated candidate. Both collectors preflight every asset's size, digest, release URL and update date before fetching any CSV. If a release changed, stop instead of downloading stale or unapproved source bytes. Local exact raw assets use the no-network `--raw-dir` option.
```sh
python3 scripts/collect-nba-pinned-candidate.py --fetch-public --out "$HOME/.prop-lock-private/nba-replacement.json"
python3 scripts/collect-ncaab-pinned-candidate.py --fetch-public --out-dir "$HOME/.prop-lock-private/ncaab-replacement"
```
Neither collector authorizes promotion; the NCAAB bulk candidate still must be combined with the exact retained caches and independently recovered school games using the existing replacement audit.

Targeted source validation run 52586335711 then matched Montréal (23) and Utah (24), without retrying the previous 30 teams. In total 781 candidate pairs were observed across all 32 clubs over the two source probes; uniqueness was checked within each probe, not across the two separate snapshots. A complete private collection must recheck global uniqueness before any operator review. The same run verified exact NBA (2 release metadata requests) and NCAAB (3 release metadata requests) replacement asset metadata; it retained no CSV or normalized archive and did not promote either baseline. Routine CI remains offline; public probes are manual-only.
