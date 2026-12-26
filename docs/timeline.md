# Property timelines (0.0.19)

Use the same bounded state graph for an opening door leaf, a moving sign, or a fading HUD. All playback is local and deterministic for identical timestep/input sequences. No model or internet connection is required.

## Try it in the editor

1. Select a nonphysical cube, model, or group. **Add Component → Property timeline → Edit timeline** opens the state list, keyframe curve, and time cursor. The initial track animates local Y rotation. Use **Time (s)** and **Value → Set key** to insert or replace a key. Cursor preview samples the property value, not the whole scene.
2. Enter a new state name (e.g. `Open`), press **Add state** to duplicate the current state's tracks, then edit its keys. Select the original state and add an outgoing transition to `Open` on **Key held → KeyE**, with a blend in seconds. Use **Set initial** to choose the starting state.
3. **Save timeline**, then **Play**. Press E to transition. Stop returns to the authored transforms; saving the timeline is an ordinary undoable scene edit. **Reset timeline** removes it.
4. For HUD animation, open **Edit game interface**, select a widget, then **Edit timeline**. Save the timeline and then **Save interface**. For example, animate `ui.opacity` from 0 to 1; runtime playback uses the same sampler in editor Play and exported games. The in-game journal pauses simulation, including these timelines.

## Data contract for agents

Author `timeline` through existing scene `create`/`set` actions, `null` to remove it. Ordered keys are `[seconds, value]`. A single key is a constant. For example:

```json
{
  "initial":"Closed",
  "states":[
    {"name":"Closed","duration":1,"loop":false,"tracks":[{"property":"r.y","interpolation":"linear","keys":[[0,0]]}]},
    {"name":"Open","duration":0.5,"loop":false,"tracks":[{"property":"r.y","interpolation":"smooth","keys":[[0,0],[0.5,90]]}]}
  ],
  "transitions":[
    {"from":"Closed","to":"Open","when":{"on":"held","key":"KeyE"},"blend":0},
    {"from":"Open","to":"Closed","when":{"on":"released","key":"KeyE"},"blend":0.2}
  ]
}
```

- Scene tracks animate local `p.x/y/z`, `r.x/y/z` (degrees) and `s.x/y/z`. No physical movement, skeletal editing, or hitbox synchronization is implied. Put the visual on a child of a physics/controller-owned object. Existing glTF clip playback is separate.
- HUD widget tracks: `ui.opacity` (0..1), `ui.x/y` (pixel offsets from the authored anchor), `ui.scale`. Widget graphs are part of project `setGameUI`.
- Interpolation: `step`, `linear`, or smoothstep (`smooth`). Endpoints hold outside the first/last key. When a state does not bind a property present in another state, it resolves to the initial authored value.
- Transitions use the first matching outgoing condition per tick: `{"on":"end"}`, `{"on":"held","key":"KeyE"}`, `{"on":"released","key":"KeyE"}` (not currently held), or `{"on":"flag","flag":"power_on"}`. Flags raised during gameplay become available on the following simulation tick. A blend interpolates from the last evaluated pose, including when a blend is interrupted. `loop` restarts a clip at its duration; non-looping states hold the last frame.
- Maximum per graph: 12 states, 12 tracks/state, 48 keys/track, 256 keys total, 24 transitions. State duration 0.01..120s; blends 0..10s. Names/flag IDs are 1–32 ASCII identifier characters starting with a letter. Duplicate states, guards, channels or timestamps and out-of-range values are rejected.
- By default `scene_query` and the built-in agent see summaries. A matching small graph can be included whole for the built-in agent; an oversized graph is explicitly omitted, never presented as safe to replace. For an exact MCP read, use `scene_query({timeline:{id}})` for initial state, state names and ordered transitions; add `state` for duration, loop and ordered tracks; add `property` to read one full track (up to 48 keys). Pin all reads to the same revision; reconstruct and preserve the parts you did not intend to change. `playtest` supports `expect.timeline` per checkpoint or for the final result:

```json
{"steps":[{"keys":["KeyE"],"frames":32}],"expect":{"timeline":{"name":"DoorLeaf","state":"Open","property":"r.y","value":90,"tolerance":0.01}}}
```

Use exactly one ID or unique visible name. A missing, ambiguous or hidden target, unbound property, wrong state, or actual out-of-tolerance scene transform fails the assertion. This does not claim that the object is visible to the camera or that a collider moved.
