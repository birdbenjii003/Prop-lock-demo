# Source refresh watch (phase 3.1)
Daily at 15:17 UTC, or manually, the read-only workflow compares current-season public GitHub release metadata against previously validated source asset digests. No sports odds or other paid API is queried. Maximum 13 metadata requests per run, no retries, requests stop on 403/429. No archive download, publication, or Brain promotion occurs. The summary is an operational change signal, not a freshness or accuracy guarantee.

- PIN_UNCHANGED: exact published digest and size still match the baseline.
- SOURCE_UPDATE_AVAILABLE: a changed publication requires acquisition, checksum, identity, coverage, and Brain regression validation before promotion.
- SOURCE_UNAVAILABLE: missing/conflicting metadata or transport failure; keep the last approved snapshot, investigate, and never infer data.
- BASELINE_REQUIRED: the existing NBA collector checks raw bytes on each run but does not persist validated digests. The monitor records candidate metadata only; a validated baseline must be established.
- SEASONAL_ARCHIVE: MLB's fixed 2026 Retrosheet archive is not monitored for rolling changes.

The reviewed manifest watches only current-season assets, not older seasons, independent recovery sources, live injuries, weather, rosters, schedules from ESPN's scoreboard, market odds, or season rollover. Update manifest pins together with any approved archive promotion; the tests enforce consistency for existing NFL and college pin files. NHL digests are taken from the verified acquisition log identified in the manifest. Upstream data terms continue to apply. Scheduled execution is best-effort on GitHub Actions; a successful metadata watch does not imply fresh games have been admitted.
