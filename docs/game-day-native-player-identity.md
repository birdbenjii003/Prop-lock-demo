# Non-NBA game-day player identity review

Select a historical non-NBA player in the private interface, then review game-day Scenarios for that sport and event. The selection is passed as an optional `playerKey` with the existing sport/event request. The server obtains the same event context as before; the identity review searches only the already-open historical session, not a provider. It adds zero network requests and consumes zero sports API objects. The existing NBA provider path is unchanged.

NCAAB and NCAAF use ESPN athlete/team IDs in the pinned historical workspace. An exact retained player key, name, historical team and same ID/name/team in the fresh event personnel source are required. A result labelled `RETAINED_ESPN_ID_NAME_TEAM_CORROBORATED` describes identity agreement, not current roster, availability, lineup, or provider ID verification. No report or conflicting evidence means withheld. Plain roster rows now preserve source athlete identities without inferring participation from missing starter or active flags.

NFL (GSIS), MLB (MLBAM) and NHL (NHL native IDs) are different namespaces. Never equate the numeric portion of a player ID with ESPN or map by name alone. Configure a **separate private file** using `PROP_LOCK_ESPN_IDENTITY_CROSSWALK_FILE` (the existing version-1 crosswalk structure; providerId must be the observed ESPN ID, canonicalId the native player key or historical native team). It must not be the SportsGameOdds crosswalk. Both player and selected team must have in-window entries with independent reviewed references. No real mappings are bundled. A consistent match is explicitly `REVIEWED_ESPN_CROSSWALK_CONSISTENT_UNVERIFIED`, not independently authenticated mapping or eligibility.

The endpoint rejects invalid player keys before fetching. Missing or expired source, missing historical team, wrong team, mismatched name, duplicate records, unresolved personnel identity, or absent/expired crosswalk all withhold identity. Reviewed college availability remains name-only and is displayed separately. Prediction and calibration stay disabled.

The source namespace was checked against retained NCAAF school roster reconciliation evidence (including the Mayo and Patterson 2024/2025 records). Tests use controlled event fixtures; they do not imply these historical athletes currently belong to a roster. Live coverage and actual NFL/MLB/NHL crosswalk population remain open.

## Optional pinned public-source candidate bundle (NFL / MLB)

The private Library file `prop-lock-native-id-candidates-20261229.json` contains
660 NFL GSIS/ESPN and 2,748 MLBAM/ESPN candidate pairs from StatsVine PRISM
and spilchen/baseball_id_db respectively. It is intentionally not committed.
Use a private local copy with `PROP_LOCK_NATIVE_ID_CANDIDATES_FILE`.
The exact digest is pinned in `data/native-id-candidates-20261229-pin.json`;
modified or duplicate candidate entries are rejected. Underlying source terms
and attributions remain in the bundle.

An optional candidate can substitute only for a *missing* reviewed player
mapping, and only with a separately reviewed, in-window ESPN team mapping,
an exact retained native key and name, and the same athlete ID/name/team in
fresh event evidence. A conflicting or expired reviewed mapping, duplicate
name, stale report or ambiguous team remains withheld. The result is
`PINNED_NATIVE_ID_CANDIDATE_CORROBORATED_UNVERIFIED`, never roster, injury,
availability, eligibility, market or calibration verification.
The historical NFL ID/name check is recorded as evidence, not live coverage.
NHL requires its own verified candidate source or operator-reviewed mapping.
No network requests are introduced by the candidate loader or identity review.

Candidate fallback checks both the observed ESPN ID and existing reviewed native-player records, regardless of review date. A reviewed record for another ESPN ID that is absent from the event still blocks substitution. A crosswalk without a reverse-presence check also withholds fallback. This prevents unreviewed candidates from silently overtaking operator review.
