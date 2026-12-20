# NCAAF bounded research foundation

The Node workspace exposes historical player search and combined or individual Deep Dive, Scenarios and Trait Match. Cache input must be accepted normalized historical records plus schedule and source-team evidence. Use explicit player key, stat, as-of date and user-supplied line; opponent ID is optional. No market identity is implied.

Example after restoring the validated cache:

```sh
node scripts/ncaaf-research-workspace.cjs '{"action":"search","query":"player name","asOf":"2025-11-23"}'
node scripts/ncaaf-research-workspace.cjs '{"action":"research","playerKey":"ncaaf:espn:REPLACE_WITH_ID","stat":"Rushing Yards","line":50.5,"asOf":"2025-11-23","method":"all"}'
```

Replace the example name and ID with search results. Methods: all, deepDive, scenarios, traitMatch. Historical values and conditional assumptions are separated; signed yards retained. Team aggregate statistics are contextual, never compared directly to a player line. Combined methods share historical data and cannot be counted as independent votes.

Scope: bounded 2025 cache, not comprehensive FBS coverage or current rosters. Sparse head-to-head, peer and relative opponent samples are withheld. Snap/target participation, injuries, weather, conference strength, birthdays, and travel are not verified. No predictions, probabilities, Brain, calibration, browser integration or live deployment are implied. Continue cross-sport integration and the Brain before predictive calibration.
