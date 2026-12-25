# NPC patrol, obstacle avoidance, dialogue, chained quests (0.0.12)

Place a root Cube, Sphere or Model; set role None and physics Off. Add Component → **RPG NPC** for a friendly character, **RPG enemy** for a hostile one. The RPG panel exposes the same data as agent or MCP scene create/set. NPCs need no TypeScript to walk or talk. The regular E key (Interact on touch) talks to nearest interactive character or hits the nearest enemy; a dialogue button can advance the active dialogue without requiring a separately authored HUD.

## Navigation

An enemy with an optional patrol and aggression distance:

```json
{"type":"enemy","hp":3,"damage":1,"speed":2,"radius":1,"aggro":7,"navigate":true,"clearance":0.35,"patrol":[[-4,-3],[-4,3],[2,3]]}
```

All points are world **X,Z** on the NPC's authored Y plane. NPCs loop through up to 16 waypoints. A hostile NPC chases while the player is within aggro distance; outside that it resumes its patrol. Zero aggro means patrol only, absent aggro means unlimited pursuit. A friendly NPC never pursues or damages the player. A friendly NPC pauses its patrol while talking. The patrol automatically opts into route planning in 3D; `navigate:true` also enables it without a patrol. Existing enemies with neither continue their 0.0.11 behavior.

Obstacle avoidance reads actual static Cannon collider parts (including compound colliders); floors are support surfaces rather than blocking volumes. The planner routes around expanded collider footprints, with lateral clearance derived from the NPC scale unless explicitly set (0.05–3 world units). Every proposed move must remain unobstructed. Contact and interaction for navigating NPCs also require line-of-sight. Static doors removed by triggers stop blocking. This is conservative **horizontal** navigation, not a Unity-style navmesh: it does not follow slopes, jump, navigate stairs, avoid dynamic bodies or avoid other NPCs. Side-view 2D movement remains direct in X. Start/waypoint overlaps with colliders should be avoided; impossible routes cause the character to wait rather than move through the obstacle.

Limits: 64 navigating characters, 512 physical static obstacle shapes per level; if the latter is exceeded, navigating characters stay still and obstacle-aware interactions are blocked. Up to 24 obstacle corner groups are considered per route, bounded edge checks and at most two route searches per simulation step. Search limits may stop an otherwise possible route in a large/complex maze.

## Dialogue

```json
{"type":"npc","radius":2,"speed":1,"patrol":[[0,2],[5,2]],"dialogue":["Welcome, traveler.","Take the herb to the market."]}
```

One E press opens the first line; release and press again to advance, and again to close the last line. Lines (1–8, up to 200 characters each) are plain text rendered by the game. If the character disappears or you move away, the dialogue closes without any quest submission. Simulation does not pause automatically; NPC patrol pauses while speaking.

## Chain

Three ordinary objects may contain:

```json
{"type":"quest","key":"herb","title":"Bring the herb","dialogue":["Thanks for the herb!","Here is the seal."],"chain":{"id":"market","reward":{"key":"seal","amount":1}}}
```

```json
{"type":"quest","key":"seal","title":"Visit the lighthouse","chain":{"id":"lighthouse","requires":"market","finish":true}}
```

Use a separate item object with `rpg:{type:"item",key:"herb"}` to collect the starting item. Quest IDs are unique ASCII identifiers; `requires` names another quest in the same level. On interaction (after closing all dialogue lines, if any), prerequisites must be complete and the player must have the requested item/quantity. Completion consumes the item and grants the optional reward once. A blocked reward (full inventory, stack limit) consumes nothing. Completed quests cannot repeat. `finish:true` wins the level. A quest without `chain` uses the 0.0.11 immediate-win behavior. Invalid self-dependency, missing dependency, duplicate IDs and cycles are rejected during Play / export / isolated simulation; the editor can author incomplete chains before testing. Chains are level-local and reset on restart. At most 64.

Runtime `game.status().rpg` has `dialogue` (null or `{id,speaker,text,index,total}`), `completedQuests` (IDs), `completedQuestCount`, `quest` (current nearest available quest), and `npc` (up to 64 snapshots of actual movement mode and position `{id,mode,reachable,p}`). Recent event types include `dialogue`, `questLocked`, `questNeeds`, `questComplete`, and the original `quest`. These values are run-local; stopping the editor does not alter NPC paths or the authored scene.

Run `node tests/npc-runtime-test.cjs` after building to exercise actual collider avoidance, patrol movement, interaction/departure and quest reward/final victory on the shared native simulation.
