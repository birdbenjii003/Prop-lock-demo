# Brain Phase 5B: NFL completed-week evidence

The existing scheduled ESPN collector continues four times per day. Its
calendar reconciler downloads the public nflverse/nfldata games.csv (maximum
5 MB, 20-second timeout), retaining only the selected season's event ID,
week, home/away teams and UTC kickoff. No market odds or player data from this
file are imported. The season calendar must contain exactly 272 regular-season
games, 18 weeks, all 32 teams appearing exactly 17 times and no duplicate IDs or
team-week pairs. Only explicit LA→LAR and WAS→WSH aliases are used.

The current ESPN schedule must match every expected game for a single week.
Missing event-level week fields can be recovered only by exact ESPN ID, teams,
and kickoff against that calendar; conflicting explicit fields are rejected.
A completed week must contain its exact expected games and explicit final
status, not just a post state. The shortfall from 16 games is only considered
a bye count after this full-season reconciliation. No missing game is silently
counted as a bye.

The collector retains the first valid completed-week snapshot by season/week
in data/live/nfl_completed_weeks.json. The season calendar is saved separately
in data/live/nfl_week_calendar.json. The prior week is requested at most once
per run if not already retained; retained evidence must still reconcile. The
existing scheduled collector commits these files when successful; calendar
failure does not stop publication of the ordinary ESPN schedule. The read-only
PR acceptance workflow probes actual sources without publishing data.

For Brain slate requests, pass nflCalendar along with nflSchedule,
nflThrough and the corresponding nflCompletedSchedule from the archive.
The calendar must be no more than seven days old at the declared snapshot.
The bridge revalidates all 272 identities; bye weeks without this evidence
continue to be withheld. Preseason, postseason, first-week season rollover
and missing or contradictory source data are withheld. Calendar schedule data
does not prove complete point-in-time stat provenance, player identity,
market lines or source authenticity. No prediction or calibrated confidence
is generated. The existing historical research methods are unchanged.

The endpoints are free public third-party sources, not a contractual live SLA.
No paid plan or new scheduled worker is added. The new acceptance workflow
is read-only; the production archive is generated on the next successful
existing scheduled run. A failed source probe is not a successful validation.
