# Brain Phase 6A — open retained historical research

Run from the repository root with restored retained sources. No provider
fetches or paid services are needed to open a session.

```js
const {openRetainedBrain}=require('./scripts/prop-lock-retained-brain.cjs');
const session=await openRetainedBrain({sports:['NFL','NBA','MLB','NHL','NCAAB','NCAAF']});
console.log(session.coverage);
const players=session.search({query:'player name'});
// Select an exact playerKey, sport, stat and applicable role from search.
// session.research(selection) returns the combined three-step report.
// session.method({...selection,method:'deepDive'}) returns an individual view.
// session.scan({candidates:[...]}) processes bounded supplied lines.
```

The session reuses existing offline source loaders and reports source
availability and the latest retained historical scope. It never downloads
missing data, merges independent college snapshots, silently substitutes
synthetic records, or claims a historical player is currently rostered.
The NFL route intentionally uses the historical repository archive; the
separate automatic NFL pregame API requires the newer live schedule and
calendar files. An explicit dated NFL historical session requires a supplied
completed week; dates alone cannot establish a weekly cutoff. Dated sports
exclude the session's asOf date and later records. Cutoffs are immutable
within a session; open a new one to change them. Historical freshness
diagnostics are not feed SLAs. Market lines and current player/team context
remain unverified; forecasts, scores and calibration stay disabled.

The existing multi-sport cache audit now checks an actual retained session
where available, with combined/individual parity. Missing cache status is
reported without recovery requests. This is a Node research entry point, not
a deployed app UI or automatic live market scanner.
