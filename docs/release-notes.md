# Tersivo 0.0.32 — Timed routes and safety checks

- The scene planner can use cumulative movement offsets for explicit two-leg walks, with separate checks for reaching the finish in order and taking the second leg alone.
- When a newly created solid sensor stops a walk short, the editor can try pass-through triggers on a disposable scene. Review shows the proposed change from Static to Off only after the unchanged suite passes and the flag is observed at the turn.
- An exact copy of a scenario need only run once. A matching idle check can be retained alongside additional requested outcomes. A single static position observation on an input step can receive explicit idle keys. Conflicting checks are rejected.
- Bounded commentary on a read-only context query is discarded. It grants no edit permission and cannot reset lookup limits.

[Contract and measurements](https://github.com/rem1xzov/Tersivo/blob/v0.0.32/docs/autonomous-agent.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.32/docs/start-ru.md)
