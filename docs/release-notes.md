# Tersivo 0.0.23 — Structured agent plans

- Supported DeepSeek Flash and Pro Chat planner requests default to JSON object output with thinking disabled. Other endpoints keep their existing wire format.
- The planner uses the validated plan shapes, input keys, trigger and result enums. Corrections identify wrappers and nested fields. Explicit output truncation stops the run without applying a prefix or repeating the same request.
- Missing Player setup for waypoint checks or trigger movement can be corrected before approval. The original tests stay fixed and Auto pauses for Review. Approved repair scope, revision checks and one-step Undo still apply.

No migration. The local provider fixtures exercise the transport and native simulation. They do not measure live model accuracy. Android is the RailRunner sample game.

[Planner details](https://github.com/rem1xzov/Tersivo/blob/v0.0.23/docs/autonomous-agent.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.23/docs/start-ru.md)
