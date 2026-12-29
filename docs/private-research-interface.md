# Prop Lock private research interface

Run from the repository root with Node.js 22 or later:

```sh
node scripts/prop-lock-research-server.cjs
```

Open http://127.0.0.1:8787/ on that same computer. To include an already prepared private NBA archive, set `NBA_PRIVATE_RETAINED_FILE` to its local file path before launching. Other supported archives are loaded using the existing retained-source loader. The server never collects sources or fetches providers. Missing sports are identified in the coverage and search views. A missing archive is not filled with sample data.

The interface is responsive, with sport-filtered or cross-sport player search, player-specific prop categories, manually supplied lines and optional opponent identifiers, combined research and direct individual method runs. Use the source's opponent team code or ID when available. It displays normalized references, historical and conditional ranges, supported source fields, sample counts and evidence limitations. No projected probability, calibration, score or live market is supplied.

The server binds loopback only, does not serve raw archive files, does not set cookies, rejects foreign origins and Host headers, and disables caching. Do not forward or publicly expose this server; it has no remote authentication. Access from an iPhone or another device requires a later authenticated private deployment or secure private access arrangement. GitHub Pages cannot execute the Node server. Existing public pages are unchanged.

The browser test uses synthetic fixtures only to verify the UI, not as evidence of real players. Six-sport historical acceptance is separate and was previously verified using real archives.

## Multi-prop research

Select a player, stat, line and optional opponent, then click **Add to batch**. Search for another player or choose a different prop and repeat (up to 20 unique selections). **Research batch** executes all three methods through the existing historical Brain scan API. The results show researched/unavailable counts, source status, and a full report for each successful selection. Duplicate selections are refused in the interface, and the underlying engine also deduplicates repeated candidate requests. Removing or clearing a selection invalidates the previous batch results. Nothing is persisted in the browser after reload. Batch results are not rankings, picks, live market discovery, or calibrated forecasts.

## Market import

The private interface can read pasted CSV content or a local CSV file (up to 20 data rows and 10 KB) from a source the user is allowed to use. Exact format:

```csv
sport,player,stat,line,role,opponent
NBA,Example Player,Points,25.5,,BOS
MLB,Example Pitcher,strikeouts,5.5,PITCHER,NYM
```

Examples are synthetic. The player field must be the exact historical display name or exact Prop Lock player key, and the stat must match an available category (case-insensitive). MLB and NHL require explicit roles; opponent is optional. Enter a source label and, if available, a UTC observation timestamp. The service rejects future or invalid timestamps; stale or missing timestamps are labeled rather than presented as current. It automatically researches resolved rows and shows explicit reasons for withheld or unavailable rows. This is historical descriptive research at the existing session cutoff, not a replay of market conditions at observation time. No official sportsbook or pick'em feed is connected, no odds or prices are imported, and no market availability, roster or prediction is verified. Raw CSV is not stored. No provider request or paid upgrade is needed.

## Optional free-tier SportsGameOdds source

SportsGameOdds documents a free Amateur plan (2,500 returned objects/month, 10 requests/minute; existing keys may differ): https://sportsgameodds.com/docs/info/rate-limiting. See https://sportsgameodds.com/docs/endpoints/getEvents and https://sportsgameodds.com/docs/data-types/stats for the source schema. An existing valid free-tier key must be set securely in the private server environment as `SPORTSGAMEODDS_API_KEY` with `PROP_LOCK_MARKET_ENABLED=true`. Do not paste it into the UI, repository or chat. Neither flag nor a paid subscription is enabled by this change.

A fetch checks the actual account usage and requires active Amateur tier, sufficient remaining quota, and a local one-minute cooldown. It then requests up to one pregame event in the chosen league and bookmaker. No retry, pagination, automatic refresh, cache upload or raw response retention. Only paired, same-book full-game over/under lines with recent timestamps and explicit event player records are displayed; documented supported stat mappings are deliberately bounded. Prepare the snapshot as CSV for existing historical research, with explicit provider provenance. The opponent field remains blank until a user supplies a confirmed native team code; no reliable cross-provider roster/identity mapping has yet been verified. No prediction, current roster confirmation or PrizePicks/Sleeper line is asserted.

The optional manual workflow **Free-tier market source probe (manual)** has no configuration fields on mobile, probes NBA/DraftKings only, and uses the existing repository secret if present and prints only aggregate diagnostics; it does not purchase, persist or publish source records. A successful synthetic test is not a successful live probe.

### Private identity crosswalk

Optional server startup environment variable: `PROP_LOCK_IDENTITY_CROSSWALK_FILE` (a private local JSON file outside the repository; do not commit it or send it to the browser). The server does not look up IDs over the network. A missing registry leaves name/stat matches provisional. Malformed, duplicate, conflicting, expired or future-reviewed entries cannot promote those matches.

The version-1 schema is an object with `version: 1` and `entries`. Each entry has `sport` (one of the six supported league IDs), `kind` (`player` or `team`), `providerId`, `aliases` (explicit provider aliases, possibly empty), `canonicalId`, `providerEvidence`, `canonicalEvidence` (distinct reviewed source references), `reviewedAt` and `validThrough` (ISO dates). Use the provider IDs reported in the private interface and compare them against independent identity records before adding a mapping. Never derive an ID from a person's name or a team abbreviation. No real mappings ship with this feature.

A consistent registry entry is operator-supplied evidence, not independently authenticated proof. The historical player ID, stat and role must still agree with retained research, and the mapped team must agree with the latest observed historical team. A disagreement is withheld rather than assuming a trade or correcting the roster. The mapped opponent is not automatically inserted into a research request. Current roster, fixture, line and calibration verification remain separate gates. No sportsbook API objects are spent on registry loading or lookup.

### Optional independent schedule comparison

Set `PROP_LOCK_SCHEDULE_ENABLED=true` at private server startup to compare the single provider event against ESPN's public league scoreboards for its Eastern-time date. It uses at most one bounded independent request per cache miss, a ten-minute in-memory cache, a local cooldown, no retries and no SportsGameOdds objects. Exact full home/away names, start time and an explicitly scheduled future state must agree; aliases, time discrepancies, and incomplete responses are withheld. ESPN team abbreviations are reported in their own namespace, not copied into historical team IDs. A matching event is independent schedule evidence only: it does not confirm individual player eligibility, current roster, line authenticity, or predictions. NFL, NBA, MLB, NHL, NCAAB and NCAAF have separately scoped schedule routes; the other five have only simulated validation. A bounded scoreboard is not proof of complete league coverage. The scoreboard endpoint is public but not a contracted API; live schema and cross-provider evidence still need validation.


### Optional NBA roster corroboration

Set `PROP_LOCK_ROSTER_ENABLED=true` together with the schedule option. Only a fresh independently matched NBA schedule with exact ESPN team IDs permits the two roster requests. NBA historical IDs come from ESPN boxscores; the roster evidence requires exact athlete ID and name, correct game-side membership, and no duplicate IDs or ambiguous names on either roster. These results are descriptive only and do not establish injury clearance, starting lineups, or provider player-ID authenticity. Both rosters reuse ten-minute memory caches; no sportsbook allowance is consumed. The independent NBA schema workflow reads public ESPN data only, never the odds provider, and reports aggregate source status rather than archiving rosters.

### Optional NBA injury context

Set `PROP_LOCK_AVAILABILITY_ENABLED=true` along with the independent schedule and roster options. The ESPN league injury endpoint is read once per ten-minute cache miss only after a fresh matched schedule and corroborated roster exist. Match exact NBA historical athlete ID, ESPN team ID and full name; retain source dates, withhold ambiguous or missing identities, and label entries older than 24 hours for stale review. The date is the feed's source date, not a verified game-day report time. No matching entry, an active designation or roster membership establishes game availability. No automatic projection adjustment or injury clearance is produced. Official game-specific NBA report extraction and verification remain separate. This optional source uses no SportsGameOdds allowance.

### Free game-day schedule observation
Set `PROP_LOCK_GAME_DAY_ENABLED=true` on the private server to enable the independent Game-day schedule panel and `POST /api/game-day-schedule` with `{sport}`. The adapter requests today's Eastern-date ESPN scoreboard by league; college scopes are ESPN group 50 (men's basketball) and group 80 (football), not a complete national schedule guarantee. One public request per league/cache miss; ten-minute in-memory expiry, six requests maximum per rolling ten minutes, one-minute per-league cooldown, no background polling, no paid quota. Game identities, time, status and venue evidence are source observations only. A cached scheduled start that has passed is no longer pregame. No automatic player/team crosswalk, player availability or weather inference, scenario adjustment, prediction or calibration. The live audit reports aggregate schema/coverage diagnostics; empty scoreboard is not proof no games are being played.
