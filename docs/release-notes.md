# Tersivo 0.0.10

A redesigned local-first workspace for building worlds with your own models.

- **Modern workspace and conversation.** A compact rounded editor, expandable full-width chat, project history, real grouped operation events and a Stop control. Russian and English, with reduced-motion support. The timeline shows editor operations, not invented model reasoning.
- **Restore a deleted model.** Ask “return this birch” or specify its original ID. The editor restores the original object and its properties from a bounded history for the open scene, preserving unrelated edits; if more than one object matches, it asks which one.
- **Auto.** Turn on the composer switch to skip review for validated current-scene plans. Edits are fenced by scene revision and selection and committed in one undo step. Auto is off by default; project-wide proposals and external permissions still have separate review.
- **Model profiles.** Save separate DeepSeek, Qwen, Kimi, GLM, local or compatible custom connections and switch from the Agent header. API credentials are stored in the operating system keyring and survive normal restarts and blank-key saves. Remove a key explicitly; Linux requires Secret Service.
- **Local model teams.** Select a lead and up to three advisors, then enable Team. They receive bounded text context and provide recommendations to the lead, which proposes the validated scene changes. Each uses its own selected endpoint and quota. No simultaneous live-scene mutations.
- **External MCP collaborators.** In Connect MCP, invite connected Codex, Claude Code, OpenCode or other compatible clients to read a scoped brief and submit advice. Run those clients yourself; choose which recommendations to import into your draft. Existing single-client MCP workflows remain supported.

[Windows and Linux downloads](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.10) · [Русский быстрый старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.10/docs/start-ru.md) · [Model profiles](model-profiles.md) · [Auto and teams](agent-team.md) · [Plugin setup](../plugins/tersivo/README.md).

The Android APK is the exported RailRunner game, not a mobile editor. Desktop binaries remain unsigned. Compare downloads against this release's SHA256SUMS. No Tersivo account, hosted API, or telemetry is required.
