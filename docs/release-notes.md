# Tersivo 0.0.25 — Terminal playtest diagnostics

- Before approval the planner folds exact idle repeats of terminal result and score. Conflicting or additional steps after an asserted ending are rejected.
- Reaching a waypoint remains mandatory. If the expected ending happens first and only arrival failed, the harness reports terminal_before_waypoint with step, distance and tolerance. The agent stops without spending requests on scene repairs.
- Eligible unscripted plans preview this conflict and pause Auto for Review. Approved tests stay fixed.

Windows and Linux desktop packages. Android is the RailRunner sample. No project migration.

[Contract and limitations](https://github.com/rem1xzov/Tersivo/blob/v0.0.25/docs/autonomous-agent.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.25/docs/start-ru.md)
