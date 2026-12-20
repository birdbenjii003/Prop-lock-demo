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
