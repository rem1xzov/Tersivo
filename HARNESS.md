# Tersivo text-agent tools

Open the editor, connect an MCP client and stay in Edit mode. The full v0.0.4 toolset remains available. Start with the smaller read tool, not a full scene dump:

1. Call `scene_query({"role":"Player","limit":1})`. It returns an object ID, its world-space position and the edit revision. Name, kind, role, ID list and pagination filters are optional. `near` takes an entity ID and sorts by distance between world-space origins, not colliders; use `radius` to restrict the result.
2. Submit `apply_batch` with that exact revision and 1–25 create/set/delete actions. Example: `{"revision":7,"actions":[{"op":"set","id":2,"name":"Scout"},{"op":"create","kind":"Sphere","p":[2,0.5,0],"role":"Pickup"}]}`. Read IDs from results. A stale revision or invalid action changes nothing. Undo reverts the entire batch.
3. Call `playtest({"steps":[{"keys":[],"frames":15},{"keys":["KeyD"],"frames":60}],"expect":{"minScore":1}})`. It runs a **copy** of the current level and returns observations and explicit pass/fail checks. No live edits, save, or input injection. Use `expect.result` (`running`, `win`, `lose`) and/or `expect.flag` if useful. Without a waypoint or explicit assertions, `passed` is null, not an automatic pass.
4. If the check failed, use the result to request a smaller scene query, propose another edit and run the same inputs again. External agents control this loop; the editor does not silently spend model tokens.

The playtest steps at a fixed 1/60 s, up to 240 ticks/12 steps on scenes of at most 256 entities, with a wall-time budget. Deterministic scripts can replay the same inputs; the harness does not seed arbitrary script randomness. A timeout is an incomplete run, not a failed game objective.

**Built-in agent:** Local project chats retain recent relevant turns and their editor outcomes. The selected provider receives only a bounded subset, not the editor history file. Unsaved project chats remain temporary. Use `assets({"includeCatalog":true})` and `place` in `apply_batch` for original semantic models; [world kit details](docs/world-kit.md). Edit scene and Generate game send a bounded metadata page ordered by requested IDs, names and gameplay roles; omissions are marked. Generate uses ordinary scene actions without deletion, script writes or play controls. Only the explicit Starter template mode sends a brief without the scene page and can propose replacing the scene, always after review. Existing chats can add bounded matching prior turns. Proposed edits are checked on a scratch scene and compiled for syntax before Review or opt-in Auto. Validation does not execute scripts or prove a level can be won. The optional **Retry invalid plan once** checkbox allows one extra request to the same API with the diagnostic and previous plan. It is off by default. Each approved batch is one undo step.

**Checks:** `node tests/harness-test.cjs` uses production query and simulation modules; `npm test` exercises the MCP/IPC paths, rollback and opt-in retry using a local provider fixture. With an editor already running, `node tools/harness-bridge.cjs <path-to-bridge>` runs a read-only stdio smoke on a small scene in Edit mode.

### External teammates (local MCP)

This is user-mediated collaboration, **not** an embedded Codex, Claude Code or OpenCode subscription. Connect/open a trusted MCP client yourself. In **Connect MCP → External teammates**, write a short task and open an invitation. Copy the client request into one or more already-connected MCP clients. Each client reads `team_brief({invitation})`, may use `scene_query` for context, then calls `team_contribute({invitation, note})`. A contribution is plain advice, not a tool command or an applied edit.

Up to four bridge sessions, 350 characters per suggestion (a second submission replaces the first), ten minutes, one project/scene/revision. Sessions and replies live in memory only. While collecting advice, MCP mutations and file actions are paused. The editor displays *actual* received notes with client-reported names; registration alone is not evidence that a collaborator answered. Choose the replies you want, add them to the chat draft, edit it and send it yourself to the selected model/team. Imported replies then follow the normal local chat history rules and provider data flow. No auto-started CLI, billing proxy, user account, cloud relay, or access to a client's provider key. A third-party MCP-compatible aggregator can contribute via the same two tools; its own authentication, permission to read the scene and data handling remain your responsibility. Without your invitation, `team_brief`/ `team_contribute` disclose nothing and change nothing. Outside an invitation/team, existing trusted MCP editing tools still work as before.

Do not paste credentials into invitations or recommendations. The editor blocks obvious credentials in a brief and silently withholds unsafe notes, including common credential formats and exact matches for up to 64 recently saved/used keys in this running process. No additional keyring reads, plaintext key cache or persistent fingerprints are used by the guard. An arbitrary secret it has never seen (including an unused profile after restart) cannot always be recognized. Review the text before sharing.

### Preview and verify a single-scene candidate (0.0.11)

Use the existing MCP `playtest` tool with optional **preview** to validate your edits *before* applying them. Example after observing revision 7:

```json
{"preview":{"revision":7,"actions":[{"op":"create","kind":"Group","name":"Lamp","script":"if (keys.includes('KeyE')) self.p[0] = 4;"}]},"steps":[{"keys":[],"frames":1},{"keys":["KeyE"],"frames":1}],"expect":{"objectAt":{"name":"Lamp","p":[4,0.5,0],"tolerance":0.01}}}
```

This stages the batch and runs fixed-step gameplay on scratch state; it does not change Edit, save, revision or Undo. IDs in `edits` are provisional. Amend the candidate using the measured result, keep the same test and start each preview from the original revision. Commit the complete verified batch separately via `apply_batch` only if desired. A stale revision must be re-read; a `complete:false` result is not a successful playtest. HUD edits use project proposals. See the [sandboxed authoring and RPG check guide](docs/autonomous-agent.md).

Use [scriptless route tests and ordered checkpoints](docs/autonomous-agent.md#0014-scriptless-route-tests) to verify player waypoints and gameplay outcomes with ordinary controls, including measured failed paths.

### Procedural geometry and spatial evidence (0.0.14)

Use a normal Model create or set action with `mesh:{parts:[...]}` for editable [procedural geometry](docs/procedural-mesh.md); do not invent asset UUIDs. Default shape sources include unit box/sphere, revolved radius-height profiles and extruded polygon outlines. Collision requires separately authored collider parts. Query `scene_query` with [diagnostics](docs/spatial-diagnostics.md) for support gaps, envelope overlaps and initial straight-corridor clearance. A clear corridor is not a gameplay guarantee; use the [route playtest](docs/autonomous-agent.md) to observe actual movement and checkpoints. Neither operation grants permission to mutate a different scene.

### Sibling layout (0.0.15)

Read scene_query first. Example apply_batch request using the returned revision and existing sibling IDs:

```json
{"revision":7,"actions":[{"op":"layout","ids":[4,8,6],"mode":"align","axis":"x"}]}
```

Use layout alone in a batch or preview stage. Pick 2–25 distinct siblings.
Align copies the first origin's local x, y or z coordinate. Distribute needs
3+ origins and nonzero spread, sorts by that coordinate then ID, and preserves
the outer coordinates. Only changed positions become set actions. A no-op is
rejected without history. Preview budgets count all picked IDs. Autonomous plans
can use layout alone in their first stage, before normal review and scope checks.

### Signed distances and grouping (0.0.16)

Each example is the sole action in a separate revision-checked batch. Read
scene_query again before the next edit. Axis coordinates are parent-local.

```json
{"op":"layout","mode":"step","axis":"x","amount":-2,"ids":[4,8,6]}
{"op":"layout","mode":"shift","axis":"y","amount":0.5,"ids":[4,8,6]}
{"op":"layout","mode":"group","ids":[4,8,6],"name":"Lanterns"}
```

Step preserves the first coordinate and follows ID list order. Shift adds
the same nonzero distance to every target. Group creates an identity-oriented
Group at the first origin and reparents siblings with adjusted local positions.
Its first result is the new group ID. Group costs one create plus one set per
sibling, so pick 2–24. Existing IDs, descendants and components remain intact.
Root-only components reject the batch. Local-coordinate scripts may need edits.
Autonomous proposals expand these operations into reviewed create/set actions
using the captured scene allocator. They remain unavailable to repair plans.

### Reliability checks (0.0.17)

The objectAt assertion checks local position by default. Set `space:"world"` to check the measured origin after applying ancestor translation, rotation and scale. Both spaces require a visible ancestor chain; names must resolve uniquely.
A collected parent hides its children even if the child ID is still present.
Repair context prioritizes the failed step before the final assertion and unrelated
successful targets. Use explicit IDs to disambiguate names. See the
[fixture comparison and limitations](docs/audit-0.0.17.md).

### Linked prefab transactions and scene sync (0.0.18)

Use the built-in Project agent or submit a revision-fenced `project_propose` with actions like these. Replace the level and entity IDs using `project_graph` and `scene_query`. Approval stays in the desktop editor.

```json
[
  {"op":"savePrefab","level":"level-1","entityId":7,"name":"Lamp","as":"$lamp","linked":true},
  {"op":"placePrefab","level":"level-1","prefab":"$lamp","at":[5,0,0],"linked":true},
  {"op":"copyObjects","level":"level-1","ids":[7,8],"offset":[2,0,0]},
  {"op":"editObject","level":"level-1","edit":{"op":"set","id":7,"name":"Street lamp"}},
  {"op":"updatePrefab","level":"level-1","prefab":"$lamp","entityId":7}
]
```

Any linked root can publish. Other edits are local until publication. Each target inherits fields still equal to the previous prefab, including individual transform axes. Changed fields stay local. Position and parent of the root always stay local. Script text and variable-length arrays merge as whole values. Adding children to the source requires a new prefab. Removing or reparenting bound children can detach the instance on save. Projects use optional version 3 binding metadata. Ordinary save/place still creates independent snapshots. Avoid resaving linked projects with older editors that discard metadata.

Copy selects up to 64 distinct IDs (25 in Arrange), includes descendants once, and allows up to 128 rows without a Player. A complete linked instance retains its binding. Only top-level picks move, in their respective parent spaces. The review contains an old-to-new ID map. Direct numeric first arguments to game.object, distance, send, remove, setPosition, setRotation and setScale are remapped within the copied set. Other IDs keep their numeric value in the destination level, even if missing there. Computed IDs, aliases, ordinary constants, strings, resource and flag keys remain unchanged. Check cross-level references before publishing. Project transactions support up to 3,000 objects and 24 actions. Undo and Redo retain one project transaction until another edit or ten minutes of inactivity.

Start a bounded scene_query with `sync:true`. Repeat the same filters with `sync:{"cursor":"<last cursor>","revision":42}` using the last page revision. Keep the new cursor and replace the metadata on every reply. If objects is present, replace the page. Otherwise check baseRevision, delete delta.removed IDs, replace or insert whole delta.upsert rows and follow delta.order if present. Restart with sync:true if local state is lost. Top-level revision is still a strict guard. Cursors are process-local, single-use and limited to 32 baselines. Missing, mismatched and uneconomical deltas return full bounded pages. No script text is added to these projections.

Local fixtures measure UTF-8 JSON bytes. With one move on a 32-row spatial page, full sync took 8,579 bytes and the delta took 599 (tests/scene-contract.test.cjs). The 100-row repair fixture used 1,249 bytes for the bounded context and 874 for the change summary with current target evidence (tests/instances-test.cjs). Repair is stateless and falls back to the bounded context on a revision mismatch or when compaction does not help. These comparisons exclude transport, model instructions and other request fields. They measure neither tokens nor model quality.

### Property timelines, tile layers and local profiling (0.0.19)

Use ordinary validated scene edits for `timeline` and `tilemap2d`; `scene_query` reports compact summaries, and its optional `tiles` query returns a bounded patch of one layer. `playtest` can assert an observed timeline state and local property. See [timeline contract](docs/timeline.md) and [2D maps](docs/2d.md). `runtime_profile {}` reads an opt-in Play capture (FPS/frame intervals, physics and script elapsed time, hot script IDs, and labeled main-process/system memory). It does not start capture or transmit anything to an external model. [Metric definitions](docs/runtime-profiler.md).

### Object tags and signals (0.0.20)

Set `{"op":"set","id":7,"tags":["gate","north"]}` through the usual revision-checked batch or inspector. This replaces membership. An empty array clears it. Tags use exact case and up to 24 Unicode letters, digits, hyphens or underscores, with up to eight distinct tags per object. The inspector offers the 16 most common tags. These are independent of asset keywords, roles and parenting. Copies retain membership and prefab inheritance treats the list as a unit.

Use `scene_query {"tag":"gate"}` to read authored rows and `playtest {"steps":[{"keys":[],"frames":1}],"expect":{"tagCount":{"tag":"gate","count":2}}}` to check visible membership after simulation. A hidden parent hides descendants. A count of zero is valid. Visibility here means present in the active hierarchy, regardless of camera framing.

In a script, `game.tagged("gate")` returns immutable visible IDs in scene order from the frame snapshot. `game.sendTag("gate","open",true)` queues a next-tick message for matching active scripts in the current level, including the sender if tagged. Read game.messages and check message.key in the receiver. Empty groups do nothing. The existing eight-command per script and 64-delivery per frame limits apply, counting every recipient. Use an input edge or state guard for one-shot events. Membership is authored, not mutable by scripts.

Design references include [Godot groups](https://docs.godotengine.org/en/stable/tutorials/scripting/groups.html), [Unity active tag lookup](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/GameObject.FindGameObjectsWithTag.html) and [Estella's shared editor/MCP approach](https://github.com/esengine/estella/blob/master/README.md). Tersivo uses its existing bounded mailbox and structured playback assertions.

### Static resource references (0.0.21)

Call `project_graph` with `{"dependencies":{"limit":8}}`. Each entry in dependencies.references has a level or prefab ID, object number when applicable, field, resource UUID (id) and expected type. Filter by resource with dependencies.id. For another page, pass dependencies.offset from nextOffset, retain the filter and pass the returned revision at top level. Restart on mismatch. Limits are 1–32, default 16. Library and exported counts are project-wide distinct UUIDs. Total counts matching reference sites, including prefab definitions.

The project planner gets the first eight sites. Missing entries in this sample do not establish that a resource is unused. Only authored music, texture and imported model fields are covered. See [audit](docs/audit-0.0.21.md).
