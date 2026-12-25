# Tersivo 0.0.12

Create a living village with terrain, characters, quests and tested game logic.

- **Seeded world generator:** editable 16–48-unit heightfields with matching rendering and physics, three biomes, recessed lake and road, separate collidable tree and building models. World recipes, terrain height probes and atomic edits are exposed to agents and MCP. No mandatory screenshots or server.
- **NPC and quest chains:** authored patrol waypoints, obstacle avoidance based on static collider footprints, enemy aggro, multi-line dialogues, item prerequisites/rewards and final quest completion. The native editor and exported player show live dialogue controls and objective state.
- **Typed game scripting:** local TypeScript diagnostics, syntax and isolated first-frame checks; read-only object snapshots, scoped transforms, per-run state, next-frame script messages and bounded commands in QuickJS. Exported games do not ship the compiler or have host file or network APIs.
- **Adaptive text agent:** choose exact 2–3 edit stages with optional checkpoint tests and mandatory final acceptance; inspect the plan, repair bounded failures on a scratch copy, recheck all checkpoints and commit only if successful. One Undo and Stop/revision guards. MCP also supports staged preview without live mutation.
- **Bramblehaven:** editable authored RPG village with generated terrain, three linked quests, patrolling NPCs, dialogue, enemy encounters, original animated models and two communicating scripts. No API key needed to play.

[Downloads](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.12) · [Русский старт](start-ru.md) · [World generation](world-generation.md) · [NPC navigation](npc-navigation.md) · [Script API](game-scripts.md) · [Agent](autonomous-agent.md) · [Bramblehaven](bramblehaven.md).

Limits: exterior buildings, visual water, one terrain per 3D level, horizontal navigation around static obstacles (not a general navmesh), level-local quest/HP/state. The editor's type checks do not prove all runtime paths. Agent fixture tests verify the harness, not paid model quality. Desktop installers remain unsigned; the Android sample is an exported game, not a mobile editor. Verify SHA256SUMS.
