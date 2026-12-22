# Prop Lock completion status — 2026-12-22 (ET)

Scope: personal research for NFL, NBA, MLB, NHL, NCAAB and NCAAF. No paid data upgrades, no automated betting, no Paper/Parlay Lab. Golf, soccer and esports are separate future sport integrations. Do not unlock prediction by green CI alone.

## Remaining-phase evidence register

| Phase | Engineering status | Evidence / release constraint |
| --- | --- | --- |
| Historical calibration benchmark | Measured, partial coverage | NBA 11/11; NFL 11/11; MLB 23/23; NHL 11/14; NCAAB 11/11; NCAAF 31/46 on original within-season replay; 40/46 on separate 2024-to-2025 retrospective transfer benchmark (below). Not market-line calibration or independent prospective validation. |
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


## NCAAF return category recovery — verified 2026-12-22

Main branch runs 51044117704 and 51044815949 passed, PRs #349 and #350 merged. Retained archive: 632 games and 42,017 player-game rows in 2024; 689 games and 46,626 rows in 2025 (1,321 games; 88,643 rows). New immutable cache: `ncaaf-kick-opening-both-v1`. The last opening-week stage used 1 public historical scoreboard request and 62 summary requests; the preceding two-round stage used 245 summary requests. Both used zero sportsbook API objects. All eight return scopes now satisfy the unchanged minimum 100 cases, 30 distinct games and 20 distinct players in each partition:

| Stat family | 2024 cases / games / players | 2025 cases / games / players |
| --- | --- | --- |
| Kick return (4 categories) | 108 / 99 / 52 | 120 / 109 / 63 |
| Punt return (4 categories) | 139 / 119 / 60 | 137 / 120 / 66 |

Separate-season historical benchmark now measures 40/46 scopes (86.96% coverage, not accuracy). The added opening date affects the retrospective date split; the data is already inspected, lines are synthetic, and return cases are conditional observed stat appearances. No prospective or actual market reliability claimed.

Six categories remain withheld: Fumbles, Fumbles Lost, Fumbles Recovered, Defensive Interceptions, Interception Yards, Interception TDs. The 1,014-game stage-2 play audit inspected 179,310 plays and found no usable IDs in the inspected participant arrays. Sparse source categories must not be converted to zeros or interpreted as comprehensive participation. A manual one-request CFBD candidate probe is implemented (`ncaaf-cfbd-probe.yml`); it needs a privately stored `CFBD_API_KEY` and has not been run. Free key: https://collegefootballdata.com/key. Official play-stat association endpoint: https://api.collegefootballdata.com/api/plays. Even a successful response requires independent game/team/player identity and complete participation verification; do not use it to approve unconditional calibration.

## Release constraints

- Preserve NBA's frozen code and untouched evaluation window. Do not tune against that window.
- Repeat suitable independent protocols for other sports only after defining frozen scope, minimum coverage and outcome evidence.
- Verify real pregame snapshots and postgame settlement separately; do not treat synthetic thresholds as actual offers.
- Keep the market manual and quota-bounded; no paid upgrades or unattended provider polling.
- Private deployment requires approved authenticated hosting that is compatible with data-retention terms and the user's budget. The current loopback interface is not a phone-accessible hosted site.
- Add new sports only with source, role, identity, history, market, method and calibration gates. Do not infer their reliability from the six existing sports.

The consolidated offline release-readiness workflow exercises fixture regression and locked protocol integrity. It uses no SportsGameOdds calls and is not a live-release approval.
