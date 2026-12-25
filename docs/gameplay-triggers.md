# Keygate: a game that does not use pickups

Open [Keygate.tersivo](../samples/Keygate.tersivo), then click **Play**. Run right first: the blue exit won't finish the level. Run left to the golden key; the objective changes. Return to the blue exit to win. Stop and Play again to reset progress. The same rules run in the HTML player and the Windows export. No scripts, model, or network connection are required.

## Make your own trigger

1. Place one **Player** and a separate, unparented Cube, Sphere, Model or Floor. Select that second object.
2. Expand **Gameplay trigger**. Pick **Player enters** or **Player leaves**, and a radius in world units. The zone is a sphere centered on the object, independent of its scale and visual mesh.
3. Choose an effect: **Set flag**, **Objective**, or **Outcome**. You can combine them. **Requires flag** is an optional condition. A flag name starts with an ASCII letter and contains up to 32 letters, digits or underscores. Flags last until the run ends; they don't change the saved project.
4. Click **Apply trigger**, save the project, and press **Play**. **Remove** clears only this rule, not its object. Existing scene undo/redo also applies to rule changes.

For example, set flag `have_key` on a key zone, then use that flag as the requirement on a different exit zone with outcome **Win**. No collectibles are needed. A start pad can show the objective, an exit may require a key, or leaving a safe zone can lose the round. The existing collect-all rule is still active if the scene also contains **Pickup** objects. Use ordinary meshes rather than Pickup for keys in non-collection games.

## Through the agent or MCP

`create` and `set` accept a `trigger` field, for example:

```json
{
  "id": 7,
  "trigger": {
    "when": "enter",
    "radius": 1,
    "require": "have_key",
    "message": "Gate unlocked.",
    "finish": "win",
    "once": true
  }
}
```

Set `trigger` to `null` to clear it. A radius of 0.1–100 is supported. Set `once:false` to react on every crossing. During Play, `state.game.flags`, `state.game.objective`, and `state.game.result` report what happened. When replaying from the editor, flag state resets but the authored rules stay.

Zones sample the player's center after simulation steps. Starting inside counts as entering on the first step, but a leave rule needs an observed inside→outside crossing. A locked trigger does **not** spend itself; leave and reenter once you have the flag. Requirements use flags from the start of the trigger pass, so overlapping zones cannot create order-dependent unlocks. If several zones show an objective in the same step, the highest object ID wins; a loss takes precedence over a simultaneous win.

`node tests/gameplay-test.cjs` checks this sample, overlapping and repeated rules, reset, invalid data and compatibility with older collection games.

**Starter template (replace scene)** can design a checkpoint route: ask “Make a game where I touch a key, a switch and finally the exit, in that order.” The model supplies 2–6 named, colored positions and objective text. The editor validates spacing, then builds ordinary, editable scene triggers. This legacy replacement always needs review. For new games in an existing scene choose **Generate game**, which plans ordinary scene components instead of a fixed layout.
