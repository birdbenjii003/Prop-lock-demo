# Brain Phase 2: bounded candidate scanning

The existing `createBrain(data)` now exposes `scan({candidates, asOf, nflThrough})`.
It accepts 1–50 caller-supplied lines, with a unique nonempty row ID, sport,
one historical player key or exact historical name, stat, numeric line,
and optional role/opponent. Example:

```js
const scan = brain.scan({
  asOf: '2025-11-11',
  nflThrough: { season: 2025, week: 10 },
  candidates: [
    { id: 'row-1', sport: 'NBA', playerKey: 'nba:123', stat: 'Points', line: 19.5 },
    { id: 'row-2', sport: 'NHL', playerKey: 'nhl:1', role: 'SKATER', stat: 'shots', line: 3.5 }
  ]
});
```

One shared cutoff applies to the batch. All sports use the existing historical
workspace rules. Name resolution requires exactly one matching historical
identity in a complete sport-specific search; no fuzzy guesses. A historical
name match does not verify the current roster. A row's `researchIndex` points
into `researches` for the full Brain output, or is null if rejected before
execution. Identical selections reuse one report; distinct lines, roles and
opponents remain distinct. Input order is retained, not ranked. Bad or
unavailable selections are surfaced per row; malformed batch addressing or
an excessive batch size rejects the scan. A processed scan is not a readiness,
prediction, or recommendation signal; inspect each result's review and gaps.

No provider requests, live slate retrieval, sportsbook line verification,
scores, projections, probabilities or calibration. The batch API intentionally
does not accept manual scenario overrides yet.
