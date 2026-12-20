# Multi-sport research integration — phase 1

`scripts/research-evidence-gateway.cjs` exposes a read-only `adapt({sport, source})`
contract for the existing research engines. It does not fetch data, alter the
engines, infer a new estimate, or establish live/market readiness.

| Sport | Accepted source | Cutoff/context notes |
| --- | --- | --- |
| NFL | combinedResearchContext output | Rebuilds existing combined evidence from the same context; excludes unaligned matchup references, no invented cutoff. |
| NBA | nbaThreeStep output | Existing shared adapter; reported player-out status preserved. |
| MLB | mlb-research.run output | Role-qualified stat retained, as-of date retained. |
| NHL | nhl-research.run output | Role-qualified stat retained, as-of date retained. |
| NCAAB | createWorkspace().run with method all | Historical identity and cutoff retained. |
| NCAAF | createWorkspace().run with method all | Signed yardage ranges/references retained, including negative lines. |

A successful bridge returns the same report keys across sports: selection,
source status, historical and conditional references, ranges with their
existing meaning, per-method evidence/status, conflicts and missing evidence.
It rejects unsupported sport/selection mismatches, malformed values, duplicate
references and inconsistent line relations. No combined score or probabilities
are generated. Method status and references do not imply full coverage,
verified current roster, live context or statistically independent evidence.

Phase 1 validation executes actual engine functions against deterministic
fixtures plus existing regressions. These are **not** a fresh provider-data
audit and do not assert live or production readiness. Search and execution
routing, browser integration and cross-sport retained-source acceptance remain
subsequent work. Full prediction and calibration are intentionally deferred
until after sports integration and the Brain.

## Phase 2 — unified historical search and execution

`scripts/multisport-research-workspace.cjs` provides a Node
`createWorkspace(data)` interface. Supply immutable, already-acquired source
snapshots for the lifetime of the workspace; construct a new workspace when
data changes. College indexes and the most recent other-sport cutoff are
reused. No provider acquisition, UI or automatic market selection is included.

| Input key | Historical input |
| --- | --- |
| NFL | `{profiles}` from existing CSV import, canonical GSIS IDs only; noncanonical/demo profiles counted and excluded. |
| NBA | `{rows}` matching nba-history-foundation normalized completed-game input. |
| MLB/NHL | `{rows}` from the respective normalized history foundations. |
| NCAAB | `{rows, teamEvidence}` for existing college workspace. |
| NCAAF | `{rows, games, sourceEvidence}` for existing college workspace. |

`search({query, sport?, asOf, nflThrough, limit})` searches one or all six
loaded sports, exposing distinct sport/player identities, stat and role choices,
observed team, and per-sport coverage or explicit unavailability. Results are
historical candidates, not roster or per-stat sample readiness guarantees.
`asOf` is exclusive for dated sports. NFL weekly imports do not carry
game dates; require a caller-supplied last completed `nflThrough:{season,week}`
(inclusive) instead of fabricating dates. NFL name and position are imported
profile metadata, not a historical roster verification.

`run({sport, playerKey, stat, role?, line, opponent?, asOf, nflThrough,
method:'all'|'deepDive'|'scenarios'|'traitMatch', ...sportOptions})` invokes the
actual native engine and validates the returned selection against the shared
gateway. Individual views expose the same method detail and references as the
combined result; the current native engines compute the combined research
internally (not independent execution of a single method). Role is required for
MLB and NHL. Unsupported options fail instead of silently changing the request.

This layer is historical only; existing source-side history evidence may
be supplied for college but no live context is wired. NFL unaligned matchup
references remain excluded from combined direction, even if manual historical
Trait Match detail is available. Prediction and calibration stay disabled.
Phase 2 acceptance uses deterministic engine fixtures with cross-sport search,
cutoff enforcement, identity and role checks, missing sources, and individual
versus combined parity. Retained-real-data acceptance and browser integration
are still outstanding.
