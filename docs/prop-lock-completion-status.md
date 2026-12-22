# Prop Lock completion status — 2026-12-21 (ET)

Scope: personal research for NFL, NBA, MLB, NHL, NCAAB and NCAAF. No paid data upgrades, no automated betting, no Paper/Parlay Lab. Golf, soccer and esports are separate future sport integrations. Do not unlock prediction by green CI alone.

## Remaining-phase evidence register

| Phase | Engineering status | Evidence / release constraint |
| --- | --- | --- |
| Historical calibration benchmark | Measured, partial coverage | NBA 11/11; NFL 11/11; MLB 23/23; NHL 11/14; NCAAB 11/11; NCAAF 31/46 retrospective role/stat scopes. Not market-line calibration or independent prospective validation. |
| Incremental three-step development | Development audit measured | NBA and NCAAB have separate replay audits; four-sport proxy audit below. Native method contributions are not universally validated. |
| Research decision and uncertainty | Implemented, offline regression | Fail-closed research triage, conflict/freshness/sample warnings; no confidence score or projection without verified evidence. |
| Source and quota management | Implemented, live validation partial | Optional bounded manual SportsGameOdds fetch, 10% object reserve, shared event reuse, independent schedule/roster/availability evidence where supported. Full league/book/market/roster coverage not established. |
| Player research and batch scan | Implemented, local private interface | Six-sport research, individual methods, player search, deduplicated batch and market CSV intake. No always-on automatic live discovery, remote authentication or phone deployment. |
| Independent acceptance and release | BLOCKED for live prediction | NBA locked future replay starts December 22, 2026, ends before February 1, 2027; unlock February 3 UTC. Scope is future historical-stat replay, not a verified sportsbook prediction. Other sports need prospective protocols and evidence. Actual archived pregame market lines, identities, availability and completed event outcomes are still required. |

## Four-sport incremental development audit

Verified GitHub Actions run 50977271173, PR #337: all four jobs succeeded. Observations are retained stat rows, not unique games, requests or independently validated predictions. Counts are role/stat scopes with lower MAE on both chronological development partitions, using fixed proxies. No production weights changed.

| Sport | Observations | Scopes | Deep proxy improved | Workload scenario proxy improved | Comparable opponent proxy improved |
| --- | ---: | ---: | ---: | ---: | ---: |
| NFL | 80,121 | 11 | 3 | 1 | 0 |
| MLB | 670,410 | 23 | 3 | 10 | 19 |
| NHL | 112,956 | 14 | 2 | 4 | 7 |
| NCAAF | 219,771 | 46 | 7 | 0 | 0 |

NFL and NCAAF opponent proxies had insufficient paired evidence in every scope. NHL relief-goalie categories remain sparse. Improvement counts do not establish statistical significance, causality or production accuracy. Single-stage comparisons do not prove compounded improvement over the baseline. Keep all changes experimental until separately validated.

## Release constraints

- Preserve NBA's frozen code and untouched evaluation window. Do not tune against that window.
- Repeat suitable independent protocols for other sports only after defining frozen scope, minimum coverage and outcome evidence.
- Verify real pregame snapshots and postgame settlement separately; do not treat synthetic thresholds as actual offers.
- Keep the market manual and quota-bounded; no paid upgrades or unattended provider polling.
- Private deployment requires approved authenticated hosting that is compatible with data-retention terms and the user's budget. The current loopback interface is not a phone-accessible hosted site.
- Add new sports only with source, role, identity, history, market, method and calibration gates. Do not infer their reliability from the six existing sports.

The consolidated offline release-readiness workflow exercises fixture regression and locked protocol integrity. It uses no SportsGameOdds calls and is not a live-release approval.
