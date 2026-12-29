# Tersivo 0.0.26 — Reliable agent recovery and playtests

- Retain the valid part of a recoverable single-stage agent proposal instead of rewriting both its edits and its acceptance test. Corrected proposals still require Review; the original bounds, scene scope and fixed acceptance checks remain enforced.
- Stop repeating an identical rejected proposal. Skip redundant simulations for repairs that leave scratch rows unchanged; an unchanged scene cannot be reported as a successful committed edit.
- A playtest cannot pass by silently skipping a requested input after the game ends. Scene and campaign runs share this rule. Unasserted idle waits remain optional.
- `objectAt` now supports explicit world-space coordinates, resolving the live transformed origin through ancestors. Existing tests default to local space.
- Add a reproducible native-engine, loopback-provider replay for plan success, corrective review, repeated rejection and attempts to replace retained edits. The live local-model evaluator also reports manual Review without waiting for its expiry.

Windows and Linux desktop packages. Android is the RailRunner sample. No project migration. Deterministic provider fixtures test harness behavior, not paid-model accuracy.

[Contract and limitations](https://github.com/rem1xzov/Tersivo/blob/v0.0.26/docs/autonomous-agent.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.26/docs/start-ru.md)
