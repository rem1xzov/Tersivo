# Tersivo 0.0.11

Build playable worlds, not just static scenes.

- **Gameplay:** editable RPG components for a player with HP, approaching enemies, collectible inventory and an interactive quest. Contact damage, encounters, victory/loss, and restart/reset work in the editor and exports. The bounded TypeScript/QuickJS `game` API reads gameplay state and issues validated health, inventory, event, spawn, remove and finish commands.
- **3D:** opt-in first/third-person follow camera, walk/run/jump, keyboard and touch movement, animation clip cross-fades, and up to eight manually configured collider primitives per physical object. Legacy games retain old movement and physics defaults.
- **Game UI:** manually or via reviewed project agent plans author anchored HUD and menu widgets, including live health, inventory, objective and interaction buttons. The same renderer runs offline in the editor and exported games.
- **Text harness:** explicitly enable sandboxed script authoring for one autonomous run; review the plan even in Auto. On an isolated copy, test and repair with structured measured observations and classified errors, then commit a passing plan in one Undo step. MCP can preview staged edits without changing the open scene. Tests can check health, items, defeated enemies, events and object position.
- **Mosslight Post:** a complete editable small RPG sample featuring original animated models, a collectible prism, enemy, interactive quest, usable HUD and journal. Open `MosslightPost.tersivo` and press Play, or export HTML5. This sample is authored, not claimed as live model generation.

[Windows and Linux downloads](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.11) · [Русский быстрый старт](start-ru.md) · [RPG scripting](gameplay-rpg.md) · [3D character](character-3d.md) · [Game interface](game-interface.md) · [Agent guide](autonomous-agent.md).

Limits: direct enemy pursuit, no navmesh or automatic triangle mesh colliders; per-level RPG state; anchored widgets rather than a free-form UI canvas; scripts are reviewed replacements, not arbitrary host commands. A passing test covers its assertions, not general model quality. Provider keys, accounts and usage remain local/user-managed. The Android APK is the exported RailRunner game, not a mobile editor. Desktop installers remain unsigned. Compare downloads against SHA256SUMS.
