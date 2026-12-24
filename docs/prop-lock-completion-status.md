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

Six categories remain withheld: Fumbles, Fumbles Lost, Fumbles Recovered, Defensive Interceptions, Interception Yards, Interception TDs. The 1,014-game stage-2 play audit inspected 179,310 plays and found no usable IDs in the inspected participant arrays. Sparse source categories must not be converted to zeros or interpreted as comprehensive participation. The CFBD key has been configured privately and bounded development probes completed (PRs #353–355, run 51055003713). Four-game comparison: 940 play-stat associations, 30 exact rare-event player/play matches out of 32, 84/84 comparable explicit box fields, no conflicts. Across the first probe, identity and multigame runs, 16 known CFBD calls; this is not total account usage. Complete participation and independence of data feeds remain unverified.

## NCAAF official school data recovery — verified 2026-12-22

- PRs #359–361, runs 51057363583, 51058156252, 51058644145. Same two games, 243 reported appearances. Corrected extraction of linked school names: exact name/team/jersey matches improved from 53 to 117 (+64). An additional 54 appearances have two-distinct-game identity candidates (30 strictly prior, 24 requiring retrospective evidence); these are not same-game verified archive rows. One conflicting jersey, two missing starter slots; no fuzzy joins. Compact aggregate cache `ncaaf-school-season-identity-v2`.
- PRs #362–363, run 51059643704: two public school-hosted official gamebooks, 85 explicit defensive rows, 78 exact same-game normalized identity matches, four cross-source reciprocal interception team totals reconciled. Among the 78 matched rows, 77 explicit zero interception counts and 77 explicit zero interception yards missing in the sparse archive; one existing positive count and yard value matched. 75 defensive recovery observations are explicit zero and absent in the archive; three positive values matched. No existing-value conflicts. Defensive recovery is not yet verified as equivalent to the all-fumble-recovery scope. Zero-interception touchdown bounds are diagnostic, not inserted outcomes. Cache `ncaaf-gamebook-turnovers-evidence-v1` stores aggregate only.
- No CFBD or SportsGameOdds requests in the school-source phases. No player stats written, no verification status or calibration threshold changed. Remaining work: diversify gamebook coverage across both seasons, compare full fumble/lost/recovery semantics, verify same-game identities and scoring fields, and rerun the unchanged season-transfer gate. The two-game sample is not sufficient for calibration. NCAAF remains 40/46 retrospective measured scopes.

## NCAAF official school coverage and final bounded participation diagnostic — verified 2026-12-24 ET

- PRs #383–386 merged. Main runs 51518011760, 51518529928, 51519253482 and 51520549948 succeeded. The one HTTP-failed gamebook was recovered from an alternate official Arkansas source. Latest immutable cache `ncaaf-gamebook-expansion-evidence-v19`: 129 validated gamebooks, 5,354 exact-identity defensive stat candidate rows, no gamebook stat failures. Candidate five-prior coverage 2024: 566 cases / 32 games / 160 players; 2025: 485 / 32 / 130. Positive defensive-action candidate coverage 2024: 562 / 32 / 159; 2025: 478 / 32 / 129. These counts are not the chronological benchmark.
- Participation cache `ncaaf-school-participation-gamebook-v2`: 117/129 parsed starter reports, 102 complete published participant lists, zero fully mapped lists. 13,015 listed appearances, 7,175 exact retained identities, 5,840 unmapped; 2,272 defensive starter candidate rows. Only 12 withheld reports were retried; none could be safely recovered (nine starter-count conflicts, two duplicate-participant conflicts, one unapproved redirect). The successful reports and original evidence were unchanged.
- 250/258 reciprocal team recovery totals reconciled, eight did not; 259 fumble plays among 22,396 archived plays, 247 recovery text records, zero structured recovery-player IDs. Team totals and text are not complete player outcome attribution.
- Unchanged 2024-to-2025 chronological transfer, isolated shadow cohorts, explicit school interception counts and yards only: positive defensive-action cohort 2024 552 cases / 31 games / 157 players, 2025 452 / 28 / 127; official defensive starters 2024 214 / 29 / 68, 2025 185 / 22 / 55. Neither cohort passes unchanged 100/30/20 gates in both seasons. Zero new measured scopes, zero promoted verified outcomes. The positive-action cohort is selected retrospectively, not a pregame selection rule.
- No CFBD, sportsbook or public ESPN API requests in stages 18–21. No paid upgrade. Do not repeatedly retry the same PDFs absent new source evidence or a verified parser correction. Further progress requires source-confirmed complete participation identities and role, full player fumble/lost/recovery and interception-TD attribution, plus verified new late-season games for chronological depth. NCAAF remains 40/46 measured historical scopes (coverage, not accuracy), production predictions and calibration disabled.

## NHL complete published archive and NCAAF roster identity audit — verified 2026-12-24 ET

- PR #391 merged, main runs 51538610652 and 51538610751 passed. NHL: all 17 published regular-season goalie box/schedule snapshots (2010–2026), 20,380 matched games and 2,923 explicitly identified relief appearances. 33/33 retained relief rows matched exact identity, role, time and stats. Unchanged five-prior chronological benchmark produced only 3 calibration and 7 holdout cases per relief-goalie statistic (2 and 4 players respectively). No additional measured scopes; NHL remains 11/14. This is a sample-size limitation, not a broken source; do not download individual games to repeat this benchmark. An alternate pooled role-conditional research benchmark would be a distinct method requiring validation, not a pass of the original gate.
- NCAAF: roster flags rejected (run 51523491153): 154,606/154,606 marked played, 703/1,094 official school starter flags conflict. Do not use these flags as participation or role proof. Exact name/team/jersey crosswalk against two school lists instead matched 272/287 listed participants, 158 not in the normalized box archive, 22 new defensive-starter identity candidates and 58/58 existing role witnesses. Fifteen identities remained unresolved. These are identity candidates, not newly verified outcomes; source-derived role is the school list, not the roster flag. 
- Both audits used public CC BY 4.0 SportsDataverse archive downloads, upstream NHL/ESPN, and two official school PDFs; no paid API calls or changes to calibration thresholds. Neither audit promotes production predictions. NCAAF remains 40/46 measured scopes.

## Release constraints

- Preserve NBA's frozen code and untouched evaluation window. Do not tune against that window.
- Repeat suitable independent protocols for other sports only after defining frozen scope, minimum coverage and outcome evidence.
- Verify real pregame snapshots and postgame settlement separately; do not treat synthetic thresholds as actual offers.
- Keep the market manual and quota-bounded; no paid upgrades or unattended provider polling.
- Private deployment requires approved authenticated hosting that is compatible with data-retention terms and the user's budget. The current loopback interface is not a phone-accessible hosted site.
- Add new sports only with source, role, identity, history, market, method and calibration gates. Do not infer their reliability from the six existing sports.

The consolidated offline release-readiness workflow exercises fixture regression and locked protocol integrity. It uses no SportsGameOdds calls and is not a live-release approval.
