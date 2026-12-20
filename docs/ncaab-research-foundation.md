# NCAAB bounded research foundation

The Node interface `scripts/ncaab-research-workspace.cjs` provides historical player lookup by name or ESPN player key, combined research (`method: "all"`), and individual research (`deepDive`, `scenarios`, `traitMatch`). Every request needs an explicit date cutoff and the research request needs an explicit player key, stat, line and optional opponent ID/custom minutes. Search identifies historical teams, not current roster membership. The input line is user supplied, not market verified.

With an accepted current-season cache already present, run:

```sh
node scripts/ncaab-research-workspace.cjs 2027 '{"action":"search","query":"guard name","asOf":"2026-12-19"}'
node scripts/ncaab-research-workspace.cjs 2027 '{"action":"research","playerKey":"ncaab:espn:REPLACE_WITH_ID","stat":"Points","line":15.5,"asOf":"2026-12-19","method":"all"}'
```

Replace the example name and ID with search results. The module can also be imported with accepted rows and team evidence. The offline audit validates both current and prior cache sets without new provider requests. It checks search identity, all eleven stat categories, combined output and representative individual method parity.

Scope: bounded observed history, not full Division I coverage; sparse peer samples and unavailable source features remain withheld. Not connected to the browser application or deployed service. No verified market, predictive probabilities, calibrated intervals, or Brain logic. Live injuries/rotation, conference strength, travel and birthdays require verified evidence; live feeds are not guaranteed by this foundation. Continue NCAAF foundation before cross-sport Brain development and predictive calibration.
