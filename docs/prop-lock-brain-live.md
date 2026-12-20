# Brain Phase 4: pregame snapshot intake

`createBrain(data).researchSlate({snapshotAt, nflThrough, entries})` accepts up
to 50 caller-supplied pregame market snapshots. Each entry has a unique `id`,
`event` (sport, eventId, two team IDs, startsAt, observedAt, source),
`market` (sport, eventId, exact canonical playerKey, stat, line, optional
required role for MLB/NHL, team, opponent, observedAt, source), and optional
`context` array (up to three records).

Context records have type availability, lineup, or weather, sport, eventId,
observedAt, source, and value. Player availability/lineup also requires the
exact selection playerKey; weather is event-level. Availability and lineup
values contain status; weather contains venue and optional temperatureF and
windMph. Unknown, invalid, future, stale, mismatched or duplicate context is
withheld. An unverified reported out is surfaced separately, never applied as
a confirmed injury or a projection adjustment.

Timestamps are canonical UTC ISO strings. Events must start after the declared
snapshot. Review windows (minutes): market 15, schedule 360, availability 30,
lineup 15, weather 60. These windows are chosen policy, not evidence of source
authenticity, actual freshness today, or a feed SLA. No source name is trusted
as authentication. Lines and team/player/market/event relationships remain
caller-supplied and unverified. The original historical research is unchanged.

The historical scan cutoff conservatively excludes the snapshot UTC date and
its preceding UTC date because retained date-only data lacks validated
timestamp alignment. This can omit usable recent completed games. NFL market
intake is supported, but historical execution in this new slate route is
withheld until event/week calendar alignment is verified (the standalone
historical Brain route still supports a caller-supplied completed week).
Rows link to unique historical reports by researchIndex if executed.

No feed connection, automatic data fetch, odds authentication, live lineup or
injury verification, weather attribution, calibrated prediction, ranking,
or market recommendation is introduced.
