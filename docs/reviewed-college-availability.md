# Reviewed college availability (offline fallback)

This is an optional evidence-only path for NCAAF/NCAAB game-day Scenarios. It is not an automated official feed, injury diagnosis, independently verified player identity, lineup confirmation, or calibrated projection. No additional network calls are made by the fallback. Missing rows are never clearance. The normal ESPN personnel result stays separate.

## Source coverage

Use the official sport-specific report for the actual contest; conference sources apply to their covered conference matchups only, not arbitrary nonconference games. CFP reports only apply to playoff games.

- ACC: [football](https://theacc.com/sports/2025/8/28/availability-reporting-football.aspx), [men's basketball](https://theacc.com/sports/2025/12/29/availability-reporting-mbb.aspx); normal final update 120 minutes before start.
- SEC: [football](https://www.secsports.com/fbreports), [men's basketball](https://www.secsports.com/mbbreports); normal final update 90/120 minutes respectively.
- Big 12: [football](https://big12sports.com/sports/2025/8/14/FBreporting.aspx), [men's basketball](https://big12sports.com/sports/2026/1/1/MBBreporting.aspx); normal final update 90 minutes.
- Big Ten: [2026 football](https://bigten.org/sports/2026/9/10/FB_Availability_Reports.aspx); normal final update 120 minutes.
- CFP: [2026-27 football](https://collegefootballplayoff.com/sports/2026/12/8/reports); normal final update 90 minutes.

The publisher may have additional reporting exceptions and newer revisions. Recheck the latest report directly, including tournament or back-to-back games. Policy pages are not reports. Widget accessibility has not been verified as a stable automated source.

## Operator input

Set the private research process environment variable `PROP_LOCK_REVIEWED_COLLEGE_REPORTS_JSON` to an array of manually reviewed records. Do not put real reports or secrets in Git. Use the exact ESPN event ID, scheduled start, home and away IDs and team names from the fresh game-day schedule. Copy only the listed public designation, player name and team from the actual official report. Never invent the publication time or assume that an omitted player is available. Record the actual review timestamp; if no report timestamp is visible, withhold the record.

Synthetic example (not actual data):
```json
[{
  "sport": "NCAAB",
  "eventId": "123",
  "startsAt": "2026-12-29T18:00:00Z",
  "homeTeamId": "1",
  "awayTeamId": "2",
  "homeTeamName": "Example Home",
  "awayTeamName": "Example Away",
  "sourceUrl": "https://theacc.com/sports/2025/12/29/availability-reporting-mbb.aspx",
  "stage": "GAME_DAY",
  "publishedAt": "2026-12-29T16:00:00Z",
  "reviewedAt": "2026-12-29T17:00:00Z",
  "entries": [{"teamId":"1","name":"Example Player","designation":"OUT"}]
}]
```

Allowed stage values: PREGAME or GAME_DAY. Use normalized designations AVAILABLE, PROBABLE, QUESTIONABLE, DOUBTFUL, OUT, GAME_TIME_DECISION according to stage; OUT_FIRST_HALF is available for reviewed Big Ten/Big 12 football reports. Only the latest matching record is accepted (duplicate records withheld). The pregame report expires at the normal final-report deadline; early tournament deadlines require operator recheck. The time limits are conservative local gates, not claims that report contents are verified or complete. The returned `collegeAvailability` object contains name-only entries with null athlete IDs, never attached automatically to props, and no numeric adjustment. Leaving the environment unset leaves the result unknown.

Automatic acquisition, independently verified player IDs, confirmed lineups, and full coverage remain separate open gates.
