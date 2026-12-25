# Tersivo 0.0.13 — Architecture

This release focuses on making the editor and agent harness reusable rather than adding one-off solutions.

- **Shared scene contract:** one typed create/set/delete schema drives native edit validation, MCP, manual/automatic scene plans and restricted cross-level proposals. The MCP registry is shared by tool discovery, host validation and connection evidence.
- **General game planning:** Generate game acts on the current scene with declarative edits instead of requiring a collection/checkpoint template. The old starter generator is an explicit separate choice and always requires review before replacement.
- **Local object history:** recover by object name, catalog metadata or explicit ID, or undo just the last change to one object. No guessed matches or model calls for supported restoration requests. Restoring script content requires review. MCP can preview the candidate without applying it.
- **Scoped component editing:** the selected-object agent can propose compatible gameplay and rendering components and edit listed direct children. Behavior and asset changes require review even with Auto; existing selection/revision guards remain.
- **Shared gameplay rules and transforms:** common event/effect runtime for contacts, triggers, RPG interactions and sandboxed commands; explicit Spin instead of implicit rotation on new cubes. Older projects migrate legacy spin settings. Editor, game export and text/script queries share local/world transform math.
- **Shared provider transport:** three supported protocols share request sizing, response normalization, cancellation and credential handling. Modes retain their separate permission and review policies.
- **Asset registry:** built-in metadata and procedural placement use one catalog, with declared model identity, nominal size, tags and collision hints. Imported model dimensions and semantics are not guessed. The harness distinguishes primitives from imported/real model geometry.

[Downloads](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.13) · [Русский старт](start-ru.md) · [Scene contract](scene-edit-contract.md) · [Object history](object-history.md) · [Gameplay rules](gameplay-rules.md) · [Agent and MCP](../HARNESS.md).

Bramblehaven, Mosslight Post and the older playable samples remain available. Save a copy before upgrading an older project. This is not a new game-genre generator or an AI mesh-generation service: models still have to produce valid, supported edits, and real asset availability matters. Fixture tests verify the harness, not paid model quality. Desktop installers remain unsigned; the Android sample is an exported game, not a mobile editor.
