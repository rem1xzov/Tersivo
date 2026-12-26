# Tersivo 0.0.24 — Gameplay plan checks

- The planner compares new unconditional Pickup/win and Hazard/lose entry zones with the simulator's contact radius. Existing projects retain their authored behavior.
- A collection-only victory must account for all pickups even if the model checked only the outcome.
- Failed multi-direction walking tests can receive one route correction before approval. Actions, goal and time limit stay fixed. Auto pauses for Review.
- The native editor suite covers premature victory, a failed detour, scoring, Review and Undo with a local provider fixture.

Windows and Linux desktop packages. Android is the RailRunner sample. No migration or new services.

[Limits and coverage](https://github.com/rem1xzov/Tersivo/blob/v0.0.24/docs/autonomous-agent.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.24/docs/start-ru.md)
