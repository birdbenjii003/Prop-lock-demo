# Source refresh watch (phase 3.1)
Daily at 15:17 UTC, or manually, the read-only workflow compares current-season public GitHub release metadata against previously validated source asset digests. No sports odds or other paid API is queried. Maximum 13 metadata requests per run, no retries, requests stop on 403/429. No archive download, publication, or Brain promotion occurs. The summary is an operational change signal, not a freshness or accuracy guarantee.

- PIN_UNCHANGED: exact published digest and size still match the baseline.
- SOURCE_UPDATE_AVAILABLE: a changed publication requires acquisition, checksum, identity, coverage, and Brain regression validation before promotion.
- SOURCE_UNAVAILABLE: missing/conflicting metadata or transport failure; keep the last approved snapshot, investigate, and never infer data.
- BASELINE_REQUIRED: if an NBA digest baseline is absent, the monitor records candidate metadata only. A verified NBA baseline was established 2026-12-28 after source acquisition, coverage, and offline Brain validation (see the NBA pin).
- SEASONAL_ARCHIVE: MLB's fixed 2026 Retrosheet archive is not monitored for rolling changes.

The reviewed manifest watches only current-season assets, not older seasons, independent recovery sources, live injuries, weather, rosters, schedules from ESPN's scoreboard, market odds, or season rollover. Update manifest pins together with any approved archive promotion; the tests enforce consistency for existing NFL, NBA and college pin files. NHL digests are taken from the verified acquisition log identified in the manifest. Upstream data terms continue to apply. Scheduled execution is best-effort on GitHub Actions; a successful metadata watch does not imply fresh games have been admitted.

NBA baseline acquisition uses the bounded existing private collector, 6 public requests (2 metadata and 4 assets), then an offline research audit and metadata-only proof. The archive is erased from the workflow runner; the pinned digests are monitoring evidence, not a new persisted runtime archive. Run `NBA verified refresh baseline` manually for a new validation candidate. Review its evidence before changing the pin; no auto-promotion.

NFL candidate acquisition uses four public requests (two metadata and two assets). It requires the original approved complete-week snapshot to reproduce byte-for-byte, then checks monotonic complete-week coverage and offline Brain research. On 2026-12-28 the updated raw publications reproduced the exact existing normalized Week 15 archive, with no new complete-week records; the watcher baseline was advanced, but the runtime pin was deliberately left unchanged. A new complete week or prior-history correction requires separate promotion review.
