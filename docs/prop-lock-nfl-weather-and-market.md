# NFL Brain Phase 5E: venue and kickoff forecasts

The existing four-times-daily schedule job also collects a bounded batch of
Open-Meteo forecasts (https://open-meteo.com/, weather data CC BY 4.0, free
noncommercial endpoint). No paid plan or additional scheduled job is enabled.
The automatic research result attaches scenarioWeather to eligible rows. It
uses exact event IDs, kickoff, teams, ESPN venue names and retained nflverse
stadium metadata. The registry has a conservative subset of named venues.
Ambiguous stadiums (such as Highmark Stadium) and international venues are
withheld until reviewed. Retractable-roof status is not assumed; indoor and
open-sided covered venues do not consume outdoor forecasts. Unknown venue
metadata or forecast failures remain visible gaps.

The snapshot is accepted for up to six hours and only alongside the exact
source schedule and calendar timestamps. Forecasts are for the closest
available hour within 60 minutes of kickoff and at a forecast grid within
0.25 degrees of the registered venue. Only temperature, wind speed and
precipitation probability are included. These are not actual field readings,
confirmed roof positions or verified precipitation. The result does not
modify projection ranges or automatically adjust historical methods.
Actual 5E acceptance found eight aligned forecasts in 13 upcoming games.
A repeated request during unrelated 5F CI received HTTP 429. The CI weather
collector now runs only when relevant source/venue code changes or on
explicit workflow dispatch. The scheduled production job still makes at most
one weather request per run and does not retry rate-limit responses.

# NFL Brain Phase 5F: opt-in archive bridge

The existing SportsGameOdds collector remains disabled unless explicitly
enabled and supplied with an API key. The new Node API
researchArchivedNflQuotes accepts up to 500 already-retained archive quote
objects, an exact caller-supplied event mapping array
(providerEventId, eventId, home, away), an exact player mapping array
(providerPlayerId, playerKey, team), and snapshotAt in canonical UTC.
No provider requests, plan changes, source-name authentication or fuzzy
identity joins are performed.

Both quote sides must have the same provider event and player IDs, stat,
bookmaker, capture timestamp and line. Duplicates, missing provider update
times, stale quotes, conflicting team/event matches and unmapped rows are
withheld. Both capture and update must be within 15 minutes, with a future
pregame event. Paired quotes pass to the existing automatic NFL route, which
rechecks schedule, history, team and availability. The bridge reports
unverified identity and market lines even when both quotes are present.
Archives are not authenticated and manual ID mappings may still be wrong.
No automatic offer discovery, picks, prediction or calibration is enabled.
Real market ingestion is blocked on a lawful current source and independently
corroborated provider event/player IDs; synthetic fixtures only test mechanics.

# NFL Brain Phase 5G: completed outcome comparisons

gradeCompletedNflResearch({snapshotAt, markets}, options) accepts exact
pregame research rows with source, playerKey, eventId, team, stat, line,
and observedAt. The calendar and the complete retained final ESPN week
must reconcile before a current-season weekly CSV row is considered.
Only passing, rushing and receiving yards with positive recorded relevant
opportunity (attempts, carries or targets) are compared. Missing, duplicated,
wrong-team, nonfinal, stale-calendar and nonparticipation evidence stays
withheld. A valid zero-opportunity appearance may therefore be withheld.
Results are ABOVE, BELOW or EQUAL, not a settlement decision or a realized
bet result. The comparator does not authenticate offered market lines,
prove point-in-time stat provenance, apply operator void rules, predict,
calibrate, create a betting slip, or write an outcome ledger.
