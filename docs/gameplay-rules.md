# Gameplay dispatch (0.0.13)

The editor, headless playtest and exported player each construct a `Game`. Each Game owns one `GameplayRules` for that run. This internal interpreter is not a new script API or a file format. Old role, trigger, door and RPG data still load without rewriting those components.

1. An adapter detects a fact: a collectible/hazard touches the player; a zone enters/leaves; an item is reached, a quest is submitted, an attack lands, or a checked QuickJS command arrives.
2. It dispatches the event, object ID and a typed rule. Conditions include event kind, required flag, available trigger meter and a bounded inventory exchange. Missing prerequisites are rejected before applying effects. A quest can spend and reward multiple stacks atomically.
3. Effects can hide/collect an object, set a flag/HUD objective, start a timer, change HP, record a bounded event or finish the run. Loss wins a same-tick conflict regardless of adapter. Trigger flags and positive meter income are committed after zones finish; multiple spends cannot reuse funds.
4. Movement, NPC navigation/visibility, interaction choice, dialogue, scene spawn/remove, VM limits and the exact simulation phase order remain with their specialized owners. The VM does not get the router, effects, extra commands or host functions.

`Spin` is separate from gameplay dispatch: an opt-in transform component, not a side effect of being a Cube. At import, existing V1/V2 and unmarked V3 projects gain explicit 45°/s Y spin on qualifying legacy 3D cubes. The V3 document gets `gameplayVersion:1`; adding a cube or clearing spin then saving/reopening does not reinstate rotation. Exports receive those same explicit rows.

Regression coverage: `tests/gameplay-test.cjs` (cross-source outcomes, full inventories, QuickJS commands and explicit spin), `tests/project-test.cjs` (native project migration/reopen), `tests/components-panel-test.cjs` (add/edit/remove via the real inspector), existing RPG, NPC, trigger and script suites.
