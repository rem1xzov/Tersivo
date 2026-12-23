# Tersivo text-agent tools

Open the editor, connect an MCP client and stay in Edit mode. The full v0.0.4 toolset remains available. Start with the smaller read tool, not a full scene dump:

1. Call `scene_query({"role":"Player","limit":1})`. It returns an object ID, its world-space position and the edit revision. Name, kind, role, ID list and pagination filters are optional. `near` takes an entity ID and sorts by distance between world-space origins, not colliders; use `radius` to restrict the result.
2. Submit `apply_batch` with that exact revision and 1–25 create/set/delete actions. Example: `{"revision":7,"actions":[{"op":"set","id":2,"name":"Scout"},{"op":"create","kind":"Sphere","p":[2,0.5,0],"role":"Pickup"}]}`. Read IDs from results. A stale revision or invalid action changes nothing. Undo reverts the entire batch.
3. Call `playtest({"steps":[{"keys":[],"frames":15},{"keys":["KeyD"],"frames":60}],"expect":{"minScore":1}})`. It runs a **copy** of the current level and returns observations and explicit pass/fail checks. No live edits, save, or input injection. Use `expect.result` (`running`, `win`, `lose`) and/or `expect.flag` if useful. Without expectations, `passed` is null, not an automatic pass.
4. If the check failed, use the result to request a smaller scene query, propose another edit and run the same inputs again. External agents control this loop; the editor does not silently spend model tokens.

The playtest steps at a fixed 1/60 s, up to 240 ticks/12 steps on scenes of at most 256 entities, with a wall-time budget. Deterministic scripts can replay the same inputs; the harness does not seed arbitrary script randomness. A timeout is an incomplete run, not a failed game objective.

**Built-in agent:** Edit scene sends a bounded text summary (up to 48 objects, ordered by explicit #ID, matching names and gameplay roles; omissions are marked); generate game still sends only the prompt initially. Proposed edits are validated against a scratch scene and compiled for syntax before the user chooses Apply. Validation does not execute scripts or prove a level can be won. The optional **Retry invalid plan once** checkbox allows one extra request to the same API with the diagnostic and previous plan. It is off by default. Each approved batch is one undo step.

**Checks:** `node harness-test.cjs` uses production query and simulation modules; `npm test` exercises the MCP/IPC paths, rollback and opt-in retry using a local provider fixture. With an editor already running, `node harness-bridge.cjs <path-to-bridge>` runs a read-only stdio smoke on a small scene in Edit mode.
