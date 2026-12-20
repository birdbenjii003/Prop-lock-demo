# Brain Phase 5C: automatic NFL research from retained sources

Use the Node API exported by scripts/prop-lock-brain.cjs:

```js
const {researchPublishedNflMarkets}=require('./scripts/prop-lock-brain.cjs');
const result=researchPublishedNflMarkets({markets:[{
  id:'selection-1',eventId:'<exact ESPN event ID>',
  playerKey:'id:00-0000000',stat:'Rushing Yards',line:50.5,
  team:'ATL',observedAt:'<ISO UTC observation timestamp>',
  source:'caller-supplied market source'
}]});
```

The values above are placeholders, not an offered market. The route derives
the opponent, event timestamp and previous regular-season cutoff automatically.
It reads the standard local data/live files once per invocation and rejects
missing, stale, mismatched or incomplete schedule/calendar/archive evidence.
The cutoff is the immediately preceding week; there is no silent fallback
to older completion evidence. The supplied market must be observed within
15 minutes of the declared research snapshot before kickoff. A caller may
optionally supply snapshotAt for bounded replay; default is server UTC time.

Historical NFL data is read from the existing repository archive plus the
season-specific current CSV via the existing site importer. Future raw rows
are excluded before eligibility and usage shares are calculated. Current-season
team/opponent rows must match the enumerated calendar; conflicting rows are
withheld and every scheduled team must be represented at the cutoff. Duplicate
conflicting identities fail closed. This is a team coverage check, not proof
that every player or every stat is present. A market player's latest retained
team must align in the same season; a historical team match does not verify a
current roster or injury status. The original three research methods are
unchanged. Results expose all three method details and evidence-quality gaps.

This route accepts a supplied stat line, not an operator feed. Live market
discovery, current roster/availability verification and historical point-in-time
stat provenance are not established. No projections, scores, rankings or
calibrated probabilities are produced. The existing researchSlate and standalone
historical APIs remain unchanged. The source acceptance audit uses real public
schedule and repository player data but synthetic test thresholds, never claims
that those thresholds are actual offered markets. Production use requires
published schedule, calendar and completed-week files from the existing collector.
