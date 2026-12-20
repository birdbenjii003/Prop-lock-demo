# Brain Phase 5D: NFL roster and injury context

The automatic NFL route reads a retained nflverse/players GSIS-to-ESPN
crosswalk, existing 32-team ESPN roster snapshots, and the existing ESPN
injury snapshot. The crosswalk collector downloads only when its prior
snapshot is missing or at least six days old, with a 20 MB response bound
and 25-second request timeout. It stores only ID, display name and position.
Duplicate conflicting mappings are retained to detect ambiguity. No new paid
provider or separate scheduled job is added.

The reader requires a unique forward and reverse stable-ID match plus
normalized names and available role checks. It requires a current selected
team roster and all team snapshots present (stale conflicting listings are
not ignored), and a unique matched ESPN injury ID with the same team and
exact case-insensitive roster name. Source timestamps after the declared
research snapshot are rejected. Crosswalk age is at most seven days, roster
age at most 36 hours, injury report age at most 12 hours. These are existing
roster/injury review policies, not guarantees of source freshness or
availability at kickoff. No injury listing is treated as unknown, not active.

Each historical-team-aligned row exposes scenarioAvailability. A matched
Out, Injured Reserve, Suspension or Inactive report holds the automatic
pregame research row for review. Questionable/Doubtful or Active are
descriptive source-reported context only; Active does not prove game
eligibility. Unknown, stale, conflicting, absent or unlinked evidence
never becomes an automatic numerical adjustment. Historical-only research
and underlying three-step calculations remain unchanged. All source,
current roster, kickoff availability, market and calibration verification
flags remain false. No predictions or rankings are generated.

The real acceptance workflow reuses published roster/injury snapshots
without additional ESPN roster/injury requests, obtains the free crosswalk,
and tests the automatic route with synthetic thresholds (not market lines).
Production crosswalk publication requires the next successful existing
scheduled collector run.
