# MLB licensed historical archive

The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at 20 Sunset Rd., Newark, DE 19711.

Player identifier mapping: Chadwick Baseball Bureau Persons Register,
Open Data Commons Attribution License 1.0 (https://github.com/chadwickbureau/register).

Source: https://www.retrosheet.org/downloads/csvdownloads.html
Season file: https://www.retrosheet.org/downloads/2026/2026csvs.zip
Register: https://github.com/chadwickbureau/register

The existing limited MLB StatsAPI audit remains unchanged. The optional
licensed source supplies 2026 regular-season Retrosheet game/player counts
from the season release. For every row the collector matches exact RetroID
to a unique MLBAM player ID through the Chadwick register, requires exact
game/home/away/date identity, excludes forfeits, ties and suspended games,
and withholds missing/ambiguous IDs, zero opportunities, invalid counts
and source-marked official discrepancy rows. All 30 teams must be covered.
Game IDs in this archive are internal numeric encodings of date, home
team ID and game number, NOT MLBAM gamePk. Original RetroIDs are retained.
Do not join these numeric game IDs to live MLBAM events or combine this
archive with the legacy MLBAM game history without event reconciliation.

The workflow downloads the season and register at most once each when
an archive is absent. After real acceptance on main it saves the normalized
archive to a GitHub Actions cache, which is temporary and may expire or be
evicted. This is not a live feed or permanent storage guarantee. Reuse is
allowed with the attribution above, included in the archive and session
coverage. The other sports' retention policy is not changed. No prediction,
market verification or calibration is introduced.

Expanded acceptance checks both roles across all 30 teams and all 17 supported
stat categories using the original three-step methods. This tests evidence
execution and parity, not completeness of every scenario or trait reference.
