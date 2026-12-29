# Final private pre-calibration readiness
Run from a complete repository checkout on the authorized **private host** after the retained sources are restored:

```sh
node --max-old-space-size=6144 scripts/prop-lock-final-readiness.cjs
```

The checker requires the exact approved NBA file and the approved NHL/NCAAB promotion directory; it refuses old fallback sources for all six sports. It runs the actual category/method parity audit once per sport, reports each missing or failing source independently, never starts calibration, does not acquire any data, and exits nonzero if historical readiness is blocked. Passing this history gate is not evidence of live identity, market settlement, or predictive performance.

## NHL candidate source
The bounded collector compares public ESPN team/roster data against the NHL team directory and roster data. It requires a unique exact team name, exact case-insensitive Unicode player name, exact full birth date, and unique native/provider IDs across the selected teams. No paid sports API calls. One explicit two-team probe uses at most six public requests; a league-wide run has at most 66. No retry or ongoing poll is added.

```sh
mkdir -m 700 -p "$HOME/.prop-lock-private"
python3 scripts/collect-nhl-identity-candidates.py --fetch-public --teams BOS TOR --out "$HOME/.prop-lock-private/nhl-id-proposals.json"
```

Omit the team flags only when deliberately reviewing the full league. The output contains **proposals**, not operator-reviewed mappings. Review the pairs against the observed sources, withhold ambiguous or stale identities, then use the existing private ESPN crosswalk schema; do not feed the proposal document directly to the runtime. Fresh event name, team and player evidence remain required. No birth dates or raw provider payloads are persisted in the proposal.

## Remaining archive admission
Exact historical continuity cannot be recreated from a SHA-256 digest alone. If the original NBA and NCAAB sources cannot be restored, each validated replacement requires a consciously reviewed new baseline with an explicit historical discontinuity and exact private bytes retained. The original pins are not modified by this audit. Do not label newer candidates as approved until the private archive's exact bytes and source review are available.
