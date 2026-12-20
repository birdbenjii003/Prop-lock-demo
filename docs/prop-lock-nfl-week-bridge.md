# Brain Phase 5A: NFL schedule-to-week alignment

The existing ESPN default-scoreboard collector preserves explicit event-level
`season.year`, `season.type`, `week.number`, and boolean `status.type.completed`
as optional `season`, `seasonType`, `week`, and `completed` fields. It does not
infer a week from dates or copy the scoreboard header to individual events.
Old snapshots remain readable but cannot pass this alignment gate.

For an NFL row, `researchSlate` optionally accepts `nflSchedule` (the current
existing collector snapshot) and `nflCompletedSchedule` (a previously retained
snapshot for the caller's `nflThrough` cutoff). Exact event ID, team pair,
kickoff instant, pregame status, regular-season year and week must agree.
The current schedule must have been collected within six hours of snapshotAt.
The supplied cutoff must be in the same season and strictly before the event
week. The completed snapshot must be collected before the declared research
snapshot and contain 16 distinct final games covering all 32 canonical teams,
with explicit completion and earlier kickoff timestamps.

This deliberately withholds bye weeks, incomplete snapshots, postseason,
season rollovers, mismatched team aliases and missing calendar fields. It
does not establish complete historical point-in-time provenance or guarantee
that the provider's scoreboard is exhaustive. A passed gate is labeled
ALIGNED_SUPPLIED_UNVERIFIED; nflCutoffVerified and sourceVerified remain false.
No actual source is authenticated, no current roster is verified, and no
confirmed injury, odds, forecast, or automatic adjustment is introduced.
The existing standalone historical research and other sports are unchanged.

No network calls or paid services are added. Existing snapshot collection
continues unchanged except for retaining optional fields. Prior completed
snapshots need to be retained externally for this API; automated snapshot
retention and actual provider acceptance testing are subsequent work.
