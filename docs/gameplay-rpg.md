# RPG components and TypeScript game API

Select a root Cube, Sphere or Model and choose **Inspector → Add Component**. A plain mesh shows no RPG controls until you attach one. Adjust values in **RPG behavior**, click **Apply**, then **Play**. The same row data is accepted by scene create/set, agent plans and MCP. Stop and Play again to restart. Open the sample game in the release to try a complete quest.

| Add Component | Scene fields (key must start with an ASCII letter) | Behavior |
|---|---|---|
| RPG player | `role:"Player", rpg:{type:"player",maxHp:5}` | One player, positive HP, zero is a loss. |
| RPG item | `rpg:{type:"item",key:"prism",amount:1,radius:1.5}` | Adds to inventory once on contact. It is not a legacy Pickup: collecting the last prism does not win by itself. |
| RPG enemy | `rpg:{type:"enemy",hp:2,damage:1,speed:1,radius:1.5}` | Follows in X/Z; contact damages at most once per second across all enemies. E hits for one HP. Defeating it removes it from play. By default, simple direct pursuit; 0.0.12 adds opt-in bounded obstacle navigation/patrol. |
| RPG quest | `rpg:{type:"quest",key:"prism",amount:1,radius:2,title:"Return the lamp"}` | Approach and press E to turn in the required items. Success wins the level. If an enemy and quest overlap, E acts on the nearest target; ties use the smaller object ID. |

See [NPC navigation, dialogue and chained quests](npc-navigation.md) for additional RPG components and authored paths.

Enemy, item and quest need a root nonphysical mesh with no other game role. All values except type and the item/quest key have defaults. Key names are at most 32 characters. Make the floor physical; do not combine this goal with the legacy collect-all rule unless you want both ways to win.

### Scripting an interaction

Use **Add TypeScript** on an object with physics off other than the Player. The body runs each frame, not once per message or keypress. The editor, exported player and isolated automated playtest share the same sandbox. As before, `self.p/r/s` are writable arrays, `dt` and `time` are in seconds, and `keys` contains currently held key codes. `self.id` and `game.playerId` identify objects. Example:

```ts
if (time <= dt) {
  game.give("rations", 2);
  game.spawn("Sphere", "Signal lamp", [2, 1, 0]);
  game.emit("lampReady");
}
if (keys.includes("KeyE") && game.inventory.rations > 0 && game.hp < game.maxHp) {
  game.take("rations", 1);
  game.heal(1);
}
```

Reads: `game.hp`, `maxHp`, `inventory`, `playerId`, recent `events` (up to 8, with seq/type/id/detail), `spawned` (live runtime IDs), `time`. Use `events[].seq` to distinguish new events rather than treating an old event as a new one every frame. Reads are JSON snapshots from before this script's current invocation. To preserve your own simple run-local state, use `game.state` (bounded to 2,048 characters of JSON per script, reset on each run). Read [the complete typed game API and object interaction examples](game-scripts.md). Do not rely on any script being called while its object is hidden or once the game has finished.

Commands: `damage(n)`, `heal(n)`, `give(key,n=1)`, `take(key,n=1)`, `emit(key)`, `finish("win"|"lose")`, `spawn("Cube"|"Sphere",name,[x,y,z])`, `remove(id)`, all under `game`. They are applied in order after the script returns; no synchronous return value. A loss beats a simultaneous win. Spawn creates a non-physical primitive with an engine-assigned ID, discoverable in a spawn event next invocation. Remove accepts ordinary root leaf meshes (not player/camera, legacy game roles, parent/child hierarchy, trigger or door). Runtime changes, including removals and IDs, do not modify authored scenes or project files. Inventory and HP are level-local and reset on restart and level transition. There is no filesystem, network or shell API.

Limits: 8 commands per update, 64 per frame across scripts, 64 runtime spawns per run, 2,000 total objects, 32 inventory slots, maximum stack 9,999, last 32 gameplay events in engine status. HP, integer amounts and per-hit damage: 1–999. See the [script/export limits](../README.md) for maximum script size/count and VM controls.
