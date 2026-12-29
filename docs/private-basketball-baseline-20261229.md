# December 29 basketball research baselines

The December 29 NBA and NCAAB replacements start a new historical series. Comparisons across the prior baseline boundary have unverified continuity.

On the private research host, select this baseline with `PROP_LOCK_BASKETBALL_BASELINE=2026-12-29`. Set `NBA_PRIVATE_RETAINED_FILE` to the privately retained and replayed NBA replacement. Use the existing NCAAB replacement assembly to produce the combined candidate. With the baseline variable exported, run `node scripts/prop-lock-runtime-promotion.cjs NCAAB /private/combined-candidate.json "$PROP_LOCK_APPROVED_CANDIDATE_DIR"`. Activation verifies the exact digest and writes a separate date-specific file. Then run the final six-sport readiness audit from the repository root.

The NBA reference contains 37,113 rows. The combined NCAAB reference contains 188,933 rows. Archive retention and host acceptance require a successful private replay.
