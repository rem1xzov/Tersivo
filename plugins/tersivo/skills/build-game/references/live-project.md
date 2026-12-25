# Live scene and campaign requests in Tersivo 0.0.9

The editor must be running. Use the actual tool metadata supplied by your client. A plugin installation is not an approval to change every level. Responses below are JSON, not screen coordinates or file paths. Reply in the user's language.

## Which exact object?
1. Send `scene_query({"detail":"spatial","limit":1})`. Read `projectId`, `sceneId`, `selectedId`, `revision`. The item returned in the first page is **not necessarily the selection**. If the person said “this window” and selectedId is null, ask them to pick it.
2. Use `scene_query({"detail":"spatial","ids":[ID],"projectId":"…","sceneId":"…","revision":CURRENT})` with actual values. Inspect local and world transforms and bounds; imported meshes may have unknown bounds. For neighbors query a bounded page with `near: ID`. Bind the user's request to this identity and abandon it if context changed. A number like 4, by itself, is not a cross-level object reference.
3. For deterministic editor-enforced focus isolation, the person picks **Ask about this object** in the inspector. Built-in scoped edits may change the selected object's supported appearance/transform or create direct primitive children. General MCP tools are not restricted to the selection; do not broaden a request silently. A model inference from text and bounds is not evidence that a rendered screenshot looks correct.

## Which levels change?
1. Read `project_graph({})`. Request a specific level/page only if necessary. Observe the entry, level IDs, current revision, links, objectives and prefab IDs. Use those IDs, not approximate names.
2. Draft the smallest cross-level plan that meets the request. E.g. to add a cave after the user's existing level, use the actual observed revision and source ID in `project_propose`:
```json
{"revision":7,"actions":[{"op":"addLevel","as":"$cave","mode":"2d","name":"Cave"},{"op":"linkWin","level":"observed-level-id","to":"$cave"}]}
```
This example creates and links a level; it does not prove that the game or its route is playable.
3. Show the planned change, then wait for a human to approve it inside Tersivo. For `{id,status:"awaiting_user"}`, poll **the same tool** with `{"statusId":"returned-id"}`. Do not repeat the proposal or instruct yourself to approve it. Only `committed` changed the project. Declined, expired, failed, test_failed or stale are not success. External project_edit mutations can also require review. Do not retry with a broader scene mutation to avoid a decision.
4. To check a route across linked levels, `campaign_playtest` simulates from the authored entry. Use current revision, steps with bounded keys/frames and optional level IDs, and `expect:{result,visited}` with actual visited order. Result is one of running/win/lose. Maximum 720 input frames. Native visual behavior, display, device speed, sound and APK install are **not** verified by this simulation.
5. Native `project_file` requests still wait for the user to confirm and select the file/destination; poll with action/status + requestId as declared by its schema. `export_android_project` is an Android source project; no automatic signing, SDK install, APK build, deployment or store publication.

For a single-scene change, use `playtest` with `preview:{revision,actions}` plus your fixed steps and expect, on the active scene, **before** `apply_batch`. A bounded scratch simulation reports checks, observed RPG state, per-input trace and classified errors without touching the actual scene. Re-run the same acceptance test after repairs, then separately apply the verified batch against the same revision. For example test a quest with successive `KeyD` and `KeyE` steps and `expect:{result:"win",event:"quest"}`. No screenshots required for simulation; it does not verify how things look.
