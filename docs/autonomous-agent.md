# Autonomous game authoring (preview)

The built-in **Autonomous** mode works on the active scene, with the local HTTP or HTTPS provider you chose in the Agent panel. This is separate from the MCP connection used by external clients. The editor does not include a model or use a hidden hosted assistant; your provider’s normal limits and charges may apply.

Try this in a fresh scene: **“Create a tiny game where walking right for a second collects a golden beacon and wins. Show a test for that.”** A capable model returns the intended edits and a short input sequence with observable assertions. Unsupported formats or ill-formed model replies fail visibly; corrective requests stay within the same three-call budget. No edits are silently invented.

1. **Plan.** The first request sends your task and compact active-scene metadata to the chosen provider, not original script sources, asset bytes, local paths or unrelated scenes. Review model/host, exact object changes, repair scope, keys/frames and expected result.
2. **Approve or stop.** No live project change has happened. Approval authorizes any remaining requests (up to **two more**) to the same provider to repair the plan. It does not grant filesystem, shell, plugin-install, export or other project access. Approval expires after ten minutes.
3. **Observe.** Tersivo stages changes on a separate native scene and runs the approved playtest at 60 fixed steps/second (up to 240 steps on ≤256 objects). A failed check sends the model the actual state and diagnosis. Repairs cannot change the approved inputs/expectation, delete existing objects or edit additional fields on existing objects. Generated scripts have an extra opt-in and approval gate (below). They may change this run’s newly created objects and add objects of approved kinds. Existing scene scripts still run in the normal isolated simulation.
4. **Commit or fail.** Only passing fixed checks on the unchanged original revision commit all staged edits as one undo step. Stop, timeout, invalid plans, exhausted budgets, a switched scene, or an outside edit discard the working copy. A passing test is evidence for its listed assertions, not a guarantee of game quality.

Limits: 3 requests total; at most 1800 requested output tokens per call; 25 expanded staged/proposed actions across attempts, including catalog/world-generated rows and repairs; bounded request/response sizes. Usage is shown when returned by the provider: a missing figure is **unknown, not zero**. Stop aborts local waiting; a remote provider may already have billed or continued a request. Before approval invalid JSON, schema or structural validation can lead to a corrected full proposal. This shares the same call budget. No retries on network/HTTP errors. Method names, keys, model output and code are never translated automatically.

For contributors: `node --test tests/autonomous-agent.test.cjs` covers the approval and cancellation state machine and the three real loopback wire formats. `TERSIVO_CORE=/path/to/built/engine node tests/autonomous-native.test.cjs` uses native C++/WASM scene state, physics and Undo plus a **deterministic test provider**. It first places an unreachable pickup, observes failure, asks the fixture for one scoped repair, then proves a win using the original input. The packaged desktop integration test also calls the official renderer IPC entry point. This fixture is not a live LLM quality benchmark.

## 0.0.11: opt-in game scripts and measured RPG checks

In **Auto · build and test**, open the composer's **···** and check **Allow sandboxed scripts for this run** to let the model create/replace TypeScript tick bodies on nonphysical, non-player objects. It clears after one request. A plan containing a script **always pauses for review**, even with Auto on: inspect **Proposed edits**, the fixed acceptance test and its scope before approving. No original script is sent to the model. For existing logic this is a reviewed replacement, not a patch of private source. Repairs can revise only scripts proposed in the initial reviewed plan, not inject new scripts elsewhere. The same lead may see a bounded excerpt of its own candidate to fix it. Scripts run in the existing isolated QuickJS gameplay context, not Node or a shell. Review only trusted projects. Project mode and selected-object scope do not gain script permissions.

A script test example: create a nonphysical marker named “Lamp”, and request it moves when E is pressed. For two frames send no keys then KeyE, and expect `{"objectAt":{"name":"Lamp","p":[4,0.5,0],"tolerance":0.01}}`. The name must match **one visible object**, or supply its ID instead; the position is local. For a quest use `item:{key,min}`, `hp:{min?,max?}`, `defeatedAtLeast`, an observed `event` type, or a terminal result. Reported final inventory reflects quest consumption; use an event to prove an item was formerly collected. A nonfinished simulation reports a classified compile/start/step diagnostic with frame and known script ID, never raw project exceptions. Successful simulations include one trace point per input segment and compact final observations. There are no images or rendered-appearance assertions.

## 0.0.12: bounded adaptive stages and checkpoint regression

A capable text-only model can split a complex scene request into 2–3 precise edit stages, e.g. **world → actor setup → encounter**. The approved plan lists the actual expanded edits, fixed optional checkpoint tests and required final acceptance test, not open-ended subtasks. Simple tasks retain the existing single `actions` + `test` format. Example schema:

```json
{
  "message": "Build the route and place the encounter.",
  "stages": [
    {"label":"Route", "actions":[{"op":"place","key":"oak","p":[-3,0,-2]}]},
    {"label":"Encounter", "actions":[{"op":"create","kind":"Sphere","name":"Beacon","p":[1.6,0.5,0],"role":"Pickup"}]}
  ],
  "test":{"steps":[{"keys":["KeyD"],"frames":60}],"expect":{"result":"win","minScore":1}}
}
```

This illustrative plan assumes an existing player; actual plans must include the required actor setup. Each stage may additionally contain a `test` in the same format (e.g. observed marker position), representing a checkpoint that must also remain true in the finished game. The combined requested checkpoint and final test frames are at most 240. Runtime rechecks are separately capped. Tersivo validates each staged edit batch on a disposable native scene. The run log shows actual stage progress and checks. If a checkpoint fails, the remaining model-call budget can repair already reached edit scope; it cannot edit the final test or introduce a later stage early. After all stages, Tersivo rechecks every approved checkpoint and the final test against the complete scene. Any failure discards the entire scratch copy. **One Undo**, not one per stage, restores the live scene after success. No code ever executes in preapproval structural validation.

Repairs use a shorter scene page prioritizing authored and failing objects, compact catalog keys, unchanged fixed assertions and machine-readable validation/diagnostic data. Initial context is still paged, and neither repair nor initial context sends original script text. Provider usage remains actual reported counts; smaller context JSON is not a guarantee of any model's token bill. `completedQuest:"questId"` checks that an identified chained quest finished; `dialogue:{id,index}` checks the currently open NPC and 0-based line. These checks do not prove dialogue quality or visual layout.

The native staged provider-fixture test consumes all three requests: invalid response → corrected exact stage proposal → real failed checkpoint → scoped repair → checkpoint regression + final win. It creates a real catalog model and verifies single Undo. The same test also runs through the desktop's renderer IPC gate. No paid LLM or quality benchmark is used.

World generation expands deterministically into ordinary reviewed edits before execution; it does not grant the repair model a new terrain-generation permission. To replace terrain, request a new plan.
