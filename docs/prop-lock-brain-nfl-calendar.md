# Brain Phase 5: NFL calendar source bridge

The ESPN NFL scoreboard source probe requests two fixed, completed regular
season weeks (2025 weeks 9 and 10) using the existing public scoreboard source
convention. Request cap two, timeout 12 seconds, response cap 4 MB. It validates
scope and event/competition/team identity, and reports observed final game
counts without retaining raw responses.

The offline aligner additionally requires a fresh prospective observation,
the exact scheduled event, start time and team pair, and every returned prior
week game to be final with nonoverlapping week kickoff ranges. It does not
convert arbitrary playoff week numbers, translate team abbreviations, claim
complete schedule coverage or authenticate manually supplied payloads. The
candidate cutoff is not a verified cutoff; the new slate NFL historical
execution hold remains until validated live capture and coverage controls
can establish a safe boundary. A historical source probe cannot establish
historical as-of availability or live confirmation.

These additions are diagnostics; no prediction, adjustment, paid provider,
recurring schedule or change to the established NFL historical engine.
