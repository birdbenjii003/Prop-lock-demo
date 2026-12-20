# Brain Phase 3: evidence quality diagnostics

Each successful Brain research result (including the unique reports behind a
batch scan) now contains `quality`. It is an inventory of source-reported
historical evidence, not a confidence score. It preserves native report status,
source gaps and flags, with sample counts for history, recent history, role/team
scope, personal matchup, comparable player appearances, distinct players and
distinct games. Different scopes must not be summed or treated as independent.

Usage is native to the sport: carries/targets/etc. where recorded, minutes,
plate appearances/batters faced, or recorded college box-score volume. A
reported usage rate does not imply a known paired sample size; the latter is
null when absent. Historical role/team boundaries are surfaced when exposed.
NBA stat-history dates and NCAAB trait-feature dates support an age-at-cutoff
diagnostic; other dates are withheld when the native report does not expose
them. No date is invented from the NFL completed-week cutoff.

Small-sample review (<5 games or <3 peers) and long-gap review (>30 days)
are simple review heuristics, not validated thresholds or universal sport
readiness gates. Zero means a source reported zero; null means not exposed.
The existing Brain report status is unchanged, and an unavailable research
result has null quality. There are no quality weights, rankings, forecasts,
calibrated confidence, verified current roles or verified market lines.
