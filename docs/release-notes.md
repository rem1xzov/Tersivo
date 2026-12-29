# Tersivo 0.0.27 — Independent game scenarios and reviewed test recovery

- Agent plans can define two or three named, independent acceptance scenarios. Each starts a fresh simulation of the same candidate scene; all must pass. Checkpoints, original assertions, aggregate budgets, Review and one-step Undo remain enforced. The editor displays per-scenario results.
- Compact planner examples and component fields are derived from the production schemas. Conditional triggers, idle inputs, coordinate observers and repair scope use explicit wire syntax.
- Correct malformed action fields without replacing valid identifiers, geometry or unrelated fields when the schema identifies a repairable slot. Retain the valid test and review the corrected proposal.
- Suggest a narrowly justified correction to an erroneous static position or contact test only after a scratch simulation confirms it. Display the original and suggested test in Review, even when Auto is enabled. Explicit arrival requirements, failing additional assertions and uncertain targets are not silently waived.
- Add independent native-engine regression fixtures and a recorded-response evaluator. These validate the harness without making paid model requests; they are not a fresh DeepSeek quality score.

Windows and Linux desktop packages; Android includes the RailRunner sample game. No project migration. Direct MCP single-playtest requests remain compatible.

[Contract and limitations](https://github.com/rem1xzov/Tersivo/blob/v0.0.27/docs/autonomous-agent.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.27/docs/start-ru.md)
