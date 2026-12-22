# Retained postgame stat source adapters

This phase adds exact final-stat resolution for all six core sports. It does not fetch odds or certify actual sportsbook settlement.

- NFL: repository nflverse weekly rows, exact player ID, season/week, team and opponent, positive relevant opportunities. Native game key is a weekly composite, not a provider event ID.
- NBA: retained normalized completed ESPN/SportsDataverse appearances and eleven supported count/combo categories.
- MLB: retained Retrosheet/Chadwick or MLB box scores, exact player, game, team, opponent and batter/pitcher role. Retrosheet internal game ID is NOT an MLBAM game ID.
- NHL: retained final box scores, exact player, game, team, opponent and skater/goalie role. Unknown goalie role and invalid or zero ice time withheld.
- NCAAB: separate current/prior retained normalized completed appearances; no mixing archives.
- NCAAF: retained final summaries, exact player, game, start when available, team and opponent. Require positive explicit stat-related opportunity or source-category-linked defensive, interception, fumble or kicking action. Zero-only player rows remain withheld. Sacks and tackles for loss accept exact half-count increments; this is still descriptive comparison, not sportsbook settlement. No inferred snaps or missing zero rows. Sparse categories remain withheld.

Use `makeIndex(sport, archive).resolve(nativeSelection)` for a descriptive native stat observation. The archive is the existing retained loader's `{source,data:{rows}}` result (NFL uses the existing weekly CSV parser). Selection includes nativeGameId, playerKey, stat, role (null outside MLB/NHL), team, opponent, date or NFL season/week. Duplicate same-identity appearances are withheld.

To bridge a committed slate, use `prepare(record, receipt, bindings, archives)`. Each binding has rowId, sport, eventId (the original market event), nativeGameId, playerKey, stat, role, team, opponent, date or season/week, source, mappingEvidence, finalEvidence, startsAt, completedAt, observedAt and eventStatus FINAL. Explicit source mappings, native date alignment, and actual final timing evidence are required; the adapter never invents timestamps from historical dates. Source labels and evidence references are operator-supplied, not cryptographic attestations. The captured event's native and market namespaces must be reconciled separately. Multiple books may share one result only when their bindings agree. No missing binding can inherit another book's comparison.

The separate audit samples up to five distinct retained games per supported stat/role scope (bounded examination of 500 eligible rows) and checks actual native values and wrong-opponent rejection. NBA is retrieved into a temporary private runner file under its existing policy; other sports use retained archives. Only aggregate diagnostics are logged. No actual pregame records are reconstructed, no odds calls, no prediction accuracy or sportsbook settlement claimed. Source timing, external identity reconciliation and independent pregame timestamps remain required to run real prospective evaluations.
