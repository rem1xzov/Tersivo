# Autonomous game authoring (preview)

The built-in **Autonomous** mode works on the active scene, with the local HTTP or HTTPS provider you chose in the Agent panel. This is separate from the MCP connection used by external clients. The editor does not include a model or use a hidden hosted assistant; your provider’s normal limits and charges may apply.

Try this in a fresh scene: **“Create a tiny game where walking right for a second collects a golden beacon and wins. Show a test for that.”** A capable model returns the intended edits and a short input sequence with observable assertions. Unsupported formats or ill-formed model replies fail visibly; corrective requests share a bounded planning budget. No edits are silently invented.

1. **Inspect and plan.** The first request sends your task and compact active-scene metadata to the chosen provider, not original script sources, asset bytes, local paths or unrelated scenes. When the metadata is insufficient, the model can request bounded read-only scene observations before submitting edits. Review model/host, exact object changes, repair scope, keys/frames and expected result.
2. **Approve or stop.** No live project change has happened. Approval authorizes remaining substantive repairs (up to **two more**) and any unused read-only lookups to the same provider, within the displayed total budget. It does not grant filesystem, shell, plugin-install, export or other project access. Approval expires after ten minutes.
3. **Observe.** Tersivo stages changes on a separate native scene and runs the approved playtest at 60 fixed steps/second (up to 240 steps on ≤256 objects). A failed check sends the model the actual state and diagnosis. Repairs cannot change the approved inputs/expectation, delete existing objects or edit additional fields on existing objects. Generated scripts have an extra opt-in and approval gate (below). They may change this run’s newly created objects and add objects of approved kinds. Existing scene scripts still run in the normal isolated simulation.
4. **Commit or fail.** Only passing fixed checks on the unchanged original revision commit all staged edits as one undo step. Stop, timeout, invalid plans, exhausted budgets, a switched scene, or an outside edit discard the working copy. A passing test is evidence for its listed assertions, not a guarantee of game quality.

Limits in 0.0.28: three substantive plan/correction/repair responses plus up to two read-only context query responses (five provider requests maximum); at most 1800 requested output tokens per call; 25 expanded staged/proposed actions across attempts, including catalog/world-generated rows and repairs; bounded request/response sizes. Usage is shown when returned by the provider: a missing figure is **unknown, not zero**. Stop aborts local waiting; a remote provider may already have billed or continued a request. Before approval invalid JSON, schema or structural validation can lead to a corrected full proposal. This shares the same call budget. No retries on network/HTTP errors. Method names, keys, model output and code are never translated automatically.

For contributors: `node --test tests/autonomous-agent.test.cjs` covers the approval and cancellation state machine and the three real loopback wire formats. `TERSIVO_CORE=/path/to/built/engine node tests/autonomous-native.test.cjs` uses native C++/WASM scene state, physics and Undo plus a **deterministic test provider**. It first places an unreachable pickup, observes failure, asks the fixture for one scoped repair, then proves a win using the original input. The packaged desktop integration test also calls the official renderer IPC entry point. This fixture is not a live LLM quality benchmark.

## 0.0.11: opt-in game scripts and measured RPG checks

In **Auto · build and test**, open the composer's **···** and check **Allow sandboxed scripts for this run** to let the model create/replace TypeScript tick bodies on nonphysical, non-player objects. It clears after one request. A plan containing a script **always pauses for review**, even with Auto on: inspect **Proposed edits**, the fixed acceptance test and its scope before approving. No original script is sent to the model. For existing logic this is a reviewed replacement, not a patch of private source. Repairs can revise only scripts proposed in the initial reviewed plan, not inject new scripts elsewhere. The same lead may see a bounded excerpt of its own candidate to fix it. Scripts run in the existing isolated QuickJS gameplay context, not Node or a shell. Review only trusted projects. Project mode and selected-object scope do not gain script permissions.

A script test example: create a nonphysical marker named “Lamp”, and request it moves when E is pressed. For two frames send no keys then KeyE, and expect `{"objectAt":{"name":"Lamp","p":[4,0.5,0],"tolerance":0.01}}`. The name must match **one visible object**, or supply its ID instead; the position is local unless you supply `space:"world"` for its transformed origin. For a quest use `item:{key,min}`, `hp:{min?,max?}`, `defeatedAtLeast`, an observed `event` type, or a terminal result. Reported final inventory reflects quest consumption; use an event to prove an item was formerly collected. A nonfinished simulation reports a classified compile/start/step diagnostic with frame and known script ID, never raw project exceptions. Successful simulations include one trace point per input segment and compact final observations. There are no images or rendered-appearance assertions.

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


## 0.0.14: scriptless route tests

The editor’s autonomous test, MCP `playtest`, and candidate previews use the same test contract. A route is an **ordered input recording on one continuous game instance**, not a list of positions to assign. For example, with a Player at [0,0.5,0] and a wall across the direct path to [3,0.5,0]:

```json
{
  "steps": [
    {"moveTo":{"p":[0,0.5,-2],"tolerance":0.2},"frames":75},
    {"moveTo":{"p":[3,0.5,-2],"tolerance":0.2},"frames":75},
    {"moveTo":{"p":[3,0.5,0],"tolerance":0.2},"frames":75},
    {"keys":["KeyE"],"frames":1,"expect":{"result":"running"}}
  ],
  "expect":{"playerAt":{"p":[3,0.5,0],"tolerance":0.25}}
}
```

`moveTo` feeds the ordinary WASD controller until the player's **measured center** reaches the world-space 3D tolerance or its maximum frame count expires. It accounts for 3D character yaw. Optional `run:true` holds Shift on a 3D character controller. In side-view play only horizontal X is steered; gravity still acts on Y. Supply separate key segments for jumps, interaction or facing. No auto-jump, teleport, route search or claim about other paths. Starting within tolerance still runs an idle tick; an unchanged starting waypoint does not prove movement. Twelve input segments and 240 **requested** ticks total, even if a segment ends early. Campaign-wide `campaign_playtest` retains its existing level-bound key sequences.

Any input segment may supply a nonempty `expect` with the same observations as a final test (result, playerAt, objectAt, score, flag, meter, RPG state, etc.). A segment event is monitored during **that segment only**; a final event is monitored over all executed frames. The first failed waypoint/checkpoint stops playback. A terminal game can pass its final assertion but cannot silently skip another required waypoint, checkpoint, or segment with nonempty keys. Empty waits with no assertion need not execute once the game has ended. See `checks["step2.reached"]`, per-segment start/end frames and measured positions. Contacts at an expired waypoint are capped, real physics contacts; a floor may also be listed. They are evidence, not proof of the cause or that no other route exists. The reviewed test is still fixed across repair attempts.
### Retrieval and evidence (0.0.14)

The planner still receives the current task and fixed test(s), not unlimited scene history. For both Edit and Autonomous, a local index ranks explicit object IDs, the selected object, localized name words and authored metadata before slicing the object/asset page. A late imported UUID or tag is no longer hidden simply because other assets were imported first. This is bounded lexical search, not semantic embeddings: a missing row or unfamiliar synonym is not proof the object does not exist. The full stock-key list remains available; only relevant descriptions are expanded. Existing procedural geometry is summarized by part/triangle counts; its vertices aren't serialized into each request.

The same spatial query the editor exposes can attach estimated support/overlap evidence for up to two matched objects. Validated rules, actual simulation and human review remain distinct. If a candidate does not fit the edit schema, bounded field paths help the model revise it without echoing the previous answer. If a waypoint or intermediate expectation fails, the repair page prioritizes the observed contact/target IDs. Contact is an observation, **not** proof that a particular object caused the failure. The provider can receive a shortened trace (explicit omitted count); the editor keeps the full original report, fixed assertions, stale-revision protection, and one-step Undo.

Run `node --test tests/provider-context.test.cjs` to verify these rules without a model key. Optionally set `TERSIVO_CONTEXT_BASELINE` to a separate checkout of v0.0.13 with dependencies installed: both strategies get the same four synthetic large-scene requests through the actual Chat transport to a localhost fixture. The comparison measures UTF-8 request bytes and whether the intended object/asset ranked first, **not** provider tokens, model success on games, or visual quality.

## Structured planning in 0.0.23

For HTTPS Chat at api.deepseek.com with /chat/completions or /v1/chat/completions and deepseek-flash, deepseek-pro or their v4-prefixed equivalents, requestPlan defaults to thinking disabled and JSON object output. Programmatic planner config accepts thinking ("enabled" or "disabled") and jsonMode (boolean). These overrides are per request. There is no new profile setting. Existing profiles need no migration. Other hosts, formats and unknown model names receive neither extension.

Explicit truncation is terminal, including when a visible prefix parses. Shorten the task before restarting. A malformed plan response may receive a correction request. Two consecutive invalid JSON responses during planning stop early. All corrections and repairs share three calls.

Preflight checks playerAt and moveTo, plus directional input in unscripted scenes with a finish trigger. If the player is missing, the next proposal must preserve the final test and checkpoint positions and pass Review even in Auto. This check cannot infer arbitrary script behavior or prove that every natural-language requirement is met. After approval, out-of-scope repairs still fail. Start a new reviewed run to authorize additional changes.

The local HTTP fixture in tests/autonomous-e2e.cjs exercises a pickup repair and a missing-player gate plan on native WASM. The latter requires two proposals, one approval, a real win and one Undo. No external model is required.

## Gameplay checks in 0.0.24

A newly introduced unconditional enter zone ending in the role's own outcome before physical contact can bypass collection or hazard contact. Autonomous plans must remove the duplicate ending or express an intentional proximity zone separately. Flag-gated, meter-gated, leave and unchanged existing zones retain their behavior. Geometry uses authored scale. Animated scale and arbitrary script effects cannot be predicted. Manual authoring, MCP and existing games keep their runtime semantics.

A win in a pickup scene without scripts, RPG components or alternative win triggers also checks collectedAll. This supplements the provider assertions. It does not prove coverage of other routes or the entire request.

For a single-stage win test containing several different single WASD inputs, without scripts, waypoints or intermediate assertions, the planner can try the route locally before approval. On failure it may request one corrected sequence within the original frame count. Expanded actions and final expectations must match. Both previews count against the simulation budget. The corrected proposal requires Review even in Auto. Already fixed tests are excluded. The three-call limit includes this request. A failed route may also reflect bad geometry, in which case a fresh task may be necessary.

## Terminal tests in 0.0.25

Win and loss stop playback. After checking the original frame budget, the planner can fold an idle suffix only when each step repeats the exact terminal checkpoint (result and optional minScore). The original checkpoint and final assertions still run. Other suffixes and contradictory final results fail before approval. Start a separate test for another outcome. This normalization does not apply to approved runs or direct MCP tests.

A contact goal can end play outside a moveTo tolerance. Use keys to test contact, or choose a reachable point when position matters. The simulator still records a failed arrival. If that is the only failed check and the outcome matches, report.testIssue carries terminal_before_waypoint, step, remaining distance and tolerance. Auto pauses for Review when a single-stage script-free preview detects this conflict. Approving replays the strict test, with no waiver. If the conflict persists the run stops without repairing or committing. Other failures including wrong score, timeouts and collisions do not get this exemption from normal diagnostics. Preview frames count toward the existing simulation budget.

The native HTTP fixtures cover one successful folded checkpoint and one strict rejected waypoint. These are deterministic tests, not live model measurements.

## Reliability in 0.0.26

Repeating a rejected proposal without changing its work ends the run early. Repairs that make no scene change skip the redundant simulation, retain the previous failure evidence and may try a different scoped change if budget remains. A passing test on a net-unchanged scene is not reported as a committed edit. Skipped nonempty input segments after a terminal outcome fail scene and campaign tests. Only unasserted idle steps may be skipped; campaign level-bound segments still require execution.

`objectAt.space` accepts `local` (default) or `world`. World positions are measured in the running simulation, including parent transforms, not inferred from a name or screenshot. Both require a visible object and unique identity.

The native replay in [local agent evaluation](local-agent-eval.md) exercises the actual agent state machine with fixed provider replies and independent task oracles. It is not a live-model benchmark.

### Repairing one malformed section

Before approval, a single-stage proposal may have valid edits but a malformed test, or a valid test but malformed edits. For an otherwise exact envelope, Tersivo keeps the valid section locally and asks for just the other one. In a partially valid test the step order, valid input fields and recognized assertion fields remain fixed: a provider cannot replace an already-valid win, score or ordered checkpoint with an easier check. A reply that changes the retained section is never applied. The reconstructed proposal passes the ordinary schema, permissions, native preflight and **Review even in Auto**, within the same three provider calls. If both sections fail, the shape is ambiguous or a stage is involved, there is no section merge. Explicitly truncated responses are never salvaged.

The deterministic HTTP/native test in `tests/autonomous-e2e.cjs` submits a pickup game with an invalid result, then only its corrected test. It requires two requests, one approval, an observed win with score one, and Undo restoring the original scene. This is a protocol check, not a measured improvement on DeepSeek.


## Independent scenarios in 0.0.27

Terminal results stop their own game simulation. Distinct outcomes, such as a safe idle state, left-hand victory and right-hand defeat, use separate scenarios on the **same** candidate scene. Each starts a new game with independent input, physics and script state.

Instead of the top-level `test`, a single-stage or staged proposal may supply `tests`: an array of 2–3 differently labeled tests. Example (assumes proposed edits include a player and both outcomes):

```json
[
  {"label":"Idle is safe","steps":[{"keys":[],"frames":60}],"expect":{"result":"running"}},
  {"label":"Left wins","steps":[{"keys":["KeyA"],"frames":60}],"expect":{"result":"win","minScore":1}},
  {"label":"Right loses","steps":[{"keys":["KeyD"],"frames":60}],"expect":{"result":"lose"}}
]
```

Every scenario needs an assertion or waypoint, and at least one must require an observable nontrivial goal (a terminal state, collected item, changed position, flag, etc.). A negative/safety scenario on its own does not substitute for the original meaningful-goal rule. There is still a single 240-requested-frame limit over all scenarios **and** stage checkpoints, 25 expanded edits, three model requests, and the same cumulative simulation/retry budget. No model can remove or loosen a validated scenario, change its label/order, or replace the suite with a single test. Before validation ordinary invalid-plan correction is still available. Legacy `test` and staged checkpoint syntax are unchanged.

Scenario suites require Review even with Auto on. After repairs the entire final suite runs again, including earlier passed scenarios and all stage checkpoints. Only complete, passing checks allow the same single Undo transaction. The report lists each scenario and marks those not yet run; the overall result never passes on one successful scenario alone. A failed or interrupted run has no live edits. MCP's direct playtest/preview tool still runs its existing single requested test and optional stage checkpoints; invoke it separately for independent outcomes.

This has a deterministic HTTP integration test through native WASM and the actual editor-IPC entry point. It checks idle → win → lose on three fresh game instances, an invalid third expectation (whole candidate rejected), and a single Undo; it is not itself a measured model-quality gain.

### Reviewed test recovery in 0.0.27

For unambiguous single-stage, single-test proposals, a static position observer or a contact-input check may be suggested when the original test is wrong. The scratch engine must first pass the proposed test. The original and proposed tests are displayed together and the user must explicitly approve, even with Auto enabled. A contact check does not assert arrival at the old waypoint; an explicit arrival request or other failing assertion is not silently removed. Already approved acceptance tests stay fixed. For independent scenario suites, all existing tests remain pinned; the automatic suggestions above are limited to the legacy single-test format.

Run `node tools/agent-evaluation-replay.cjs` to exercise the deterministic native-engine contracts. Historical replies may also be replayed offline with an external redacted recording; this is a fixed-response counterfactual, not a model-quality benchmark, and exhausted recordings are inconclusive.

## Context and recovery in 0.0.28

When the initial scene page omits useful evidence, the autonomous planner can ask for a read-only observation instead of guessing an entity ID. The query envelope contains a bounded scene selector; observations are drawn from the captured revision and returned to the same configured provider. No query grants scene-edit, file, shell or network access. The original task, revision and pending acceptance requirements remain authoritative. A normal plan may still arrive without any lookup. Query requests count towards the total maximum of five provider requests, and at most three substantive responses are allowed. An exhausted or repeated lookup never changes the live scene.

Before approval, the harness can suggest a corrected test only for a measured unsupported observation. User requirements and already approved tests stay fixed. A suggestion must replay successfully, shows the previous and proposed tests in Review, and does not commit without approval. This is limited evidence-based recovery, not a general natural-language verifier. When the requested position is exact, mere contact is not proof of arrival. For a narrowly scoped route/geometry failure, a corrected position of an authored goal may also be proposed for Review while preserving the original test. No broader edit scope is granted.

A successful fixture or archived-reply replay demonstrates the covered behavior of the harness, not improved live model reliability or cost. The previous live evaluation on 0.0.26/0.0.27 found 3/6 independently working scenes on each version, and 2/6 versus 3/6 complete tasks (including the explicit multi-scenario requirement). No new paid-model quality claim follows from the 0.0.28 offline regression suite.

## Targeted fixes, spatial context and preflight in 0.0.29

Action-field corrections may use `{"patch":[{"index":0,"path":"character3d.jumpSpeed","value":1}]}` for an explicitly allowed path. The path must come from the rejected field diagnostic; use `remove:true` only for an allowed optional field. The editor merges into the locally retained original plan, validates the result and preserves the exact retained test. No arbitrary JSON patch, access to other scene state, or permission expansion is implied. Legacy full-section corrections retain the existing checks. Review remains required.

Spatial context is measured from the captured scene and can identify unambiguous nearby objects without sending the entire scene. Named/role query filters may be combined with a known `near` reference; distance is measured between world-space origins, not collision surfaces. Results carry bounded coverage and ties rather than treating an incomplete page as exhaustive. The same read-only limit, stale revision, context and action permissions remain in effect.

Script-free independent outcomes are checked on scratch state before approval. A safely correctable, witnessed authoring problem in a newly added goal may produce an explicit position-only correction; all original tests must still pass and the original/proposed positions are shown. Already approved inputs and assertions, absolute user placement instructions, existing objects and uncertain relationships are protected. Preflight cannot prove arbitrary natural-language or visual requirements. Script execution remains behind existing approval gates.

The preceding live DeepSeek comparison found 4/7 full successes in 0.0.27 versus 3/7 in 0.0.28 (23 HTTP 200 in total). These changes address observed failure mechanisms; a fixed-response replay is not evidence that the next live benchmark will improve.

## Independent paths in 0.0.30

Before the first proposal the provider adapter can suggest independent runs from the same request evidence used for pre-review corrections. Each path starts from spawn. Ambiguous controls, unsupported durations, over-budget suites and crowded context pages omit this advice. The suggestion grants no edit authority and never replaces fixed tests. In Review, check whether every requested outcome is actually covered.

Two live seven-task rounds per version used DeepSeek Flash with thinking disabled and JSON mode. The same native Scene, agent, provider, approval and Undo code ran against reconstructed scenes on both versions. Each round included a named edit, three fork games, ordered checkpoints, a reversed Russian fork and a nearest-crate edit among 47 objects. Independent playtests checked each committed scene, including idle, both movement directions and wrong-order routes where applicable. Review approval was automated.

| Version | Full passes | Calls | Input / output tokens | Cache hit / miss tokens | Median ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.0.29 | 7/14 | 23 | 62143 / 7843 | 51327 / 10816 | 2067.5 |
| 0.0.30 | 11/14 | 19 | 52587 / 5660 | 47742 / 4845 | 1470 |

All committed scenes passed the external checks. Every run restored the original scene through Undo or left it unchanged. Two retries changed retained scenarios and one suite asserted an unsupported inventory item. In each rejected run at least one raw edit batch passed the external gameplay checks when replayed alone. Those edits do not establish that the submitted tests were valid. Small sequential development sample, sensitive to cache and model variation. Token counts are not charges. Separate exploratory variants are excluded.

## Retained scenario suites in 0.0.31

For a single-stage proposal with valid independent tests and rejected edits, the next request can ask for just the complete actions array. The editor keeps the tests and original message, accepts an unchanged suite echoed in full, and rejects conflicting sections. Only the corrected proposal can reach Review after normal validation. A valid suite can still omit a user requirement, so inspect its coverage.

Two distinct failed first replies from 0.0.30 were replayed twice each through the native agent. Only the subsequent correction requests were live DeepSeek Flash calls. The old version recovered 0/4 with 8 calls and 24,465 tokens. The new one recovered 4/4 with 4 calls and 11,796 tokens. All four passed the same independent idle, left and right checks, preserved the exact suite and supported one-step Undo. These selected failures measure recovery only.

Two additional fully live rounds using the reconstructed scenes above passed 14/14 with 17 calls, 47,130 input and 4,057 output tokens, 43,262 cache hits and 3,868 misses in tokens, and a 1,414 ms median. Only two runs used the new actions-only suite recovery. Other changes in outcomes can reflect sampling variation.

A separate live round used the checked-in native replay scenes and strict scene oracles, including the original floor dimensions, marker colours and camera. Results vary with scene details.

| Version | Full passes | Calls | Total tokens | Median ms |
| --- | ---: | ---: | ---: | ---: |
| 0.0.29 | 4/7 | 13 | 36171 | 2788 |
| 0.0.30 | 4/7 | 10 | 30342 | 1648 |
| 0.0.31 | 5/7 | 9 | 27094 | 1482 |

One 0.0.29 commit failed the independent wrong-order check. Neither later version committed a failing scene in this round. The 0.0.31 failures were a fork assertion and a missed checkpoint. All 21 runs ended with the original scene restored or untouched. These are small development samples with repeated prompts.

## Timed routes and safety checks in 0.0.32

For an explicit speed, two perpendicular timed legs and a linked flag, the planner can receive estimated XZ offsets from spawn. It must still validate movement against the scene. The hint is omitted when ambiguous or too large. A rejected malformed JSON response can receive fresh planning advice. The original malformed payload is never executed.

If the first leg falls short at a solid trigger, a narrow scratch trial can set the new sensor bodies to Off. The original movement and assertions must pass, including the wrong-order scenario and a witnessed flag at the turn. The trial cannot move the triggers or change their radius, touch existing bodies, or commit silently. Inspect the before and after evidence and body changes in Review. A standalone idle assertion that exactly matches a requested safety check can be supplemented with independently validated outcomes. No assertions are dropped to obtain a pass.

Two live rounds per version used the seven original cases and eight additional cases in tools/agent-transfer-cases.cjs. Each ran the production agent and DeepSeek Flash provider on the pinned WASM engine with programmatic Review, independent checks and Undo. The added cases vary directions, actor identities, English/Russian phrasing, frame counts and movement speeds. They were fixed before development and used during iteration. They are a development benchmark, not a blind holdout.

| Version | Original | Additional | Calls | Input / output tokens | Cache hit / miss tokens | Median ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.0.31 | 13/14 | 7/16 | 42 | 111895 / 9185 | 95605 / 16290 | 1480.5 |
| 0.0.32 | 13/14 | 14/16 | 34 | 93762 / 8514 | 86770 / 6992 | 1386.5 |

All 60 scenes were restored or untouched. No committed scene failed the independent checks. Replaying raw rejected action batches without their tests found at least one working batch in two old and one new rejected runs. This does not establish that the full proposals were safe to accept. A short movement test, a self-dependent trigger and an invalid parented route remained failures. All 25 successful recorded runs from the baseline and the prior seven-case series still passed offline replay. That replay also recovered the blocked turn.

In a separate targeted trial, the same malformed first response was replayed three times per version. Subsequent live corrections recovered 0/3 versus 2/3. No additional requests were authorized by these changes. Rates and latency can vary with inference and cache conditions.
