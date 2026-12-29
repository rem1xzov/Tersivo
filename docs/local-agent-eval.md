# Local agent acceptance checks

This opt-in developer check runs the same autonomous planner, provider HTTP transport, approval/commit rules, native C++ scene registry and simulation used by the desktop agent. It exercises isolated synthetic scenes in a headless process, not the editor UI, game export, or an external MCP client. It does not read the user's project, profiles or keys. No test fixture generates a model answer.

## Run

Build the pinned native SDK and install the editor dependencies as described in the project build instructions. On Linux, that includes `bash tools/build-core-linux.sh` and `npm ci`. Start an OpenAI-chat-compatible **local inference server** yourself. Example with llama.cpp and a GGUF you already have:

```sh
llama-server -m /path/to/weights.gguf --alias local-qwen --host 127.0.0.1 --port 19241 -c 8192 -t 3 -tb 3 -np 1 --temp 0 --seed 140001 --no-warmup
```

In a second terminal:

```sh
# Free calibration, no provider requested: starters must fail, reference edits must pass.
node tools/local-agent-eval.cjs --self-test
# Actual inference; omit --report to write only to stdout.
node tools/local-agent-eval.cjs --url http://127.0.0.1:19241/v1/chat/completions --model local-qwen --report eval-result.json
```

Only literal loopback HTTP endpoints with no embedded credentials are accepted. Point this at a **real local model**, not a proxy to a paid API or a fixture. The runner does not download weights or send a key. The server controls decoding/seed; use identical settings, model bytes, task order, hardware and a fresh server for each revision. Wall time includes model inference and production review/playtest work but not model loading; it is sensitive to host load and the server's prefix cache. Chat is the default format; local compatible implementations of Responses and Anthropic can also be exercised with `--format`. Global shell proxy settings should exclude loopback.

Use `--source /path/to/other/checkout` to execute production code from another revision with the *same* benchmark cases and independent oracles. `--core DIR` (or `TERSIVO_CORE`) chooses a compiled matching engine. Each source checkout must have its package dependencies installed. `--case focused-edit|two-outcomes|ordered-checkpoints` selects a subset. Reports do not overwrite existing files.

## What counts as a pass?

The agent must commit a validated change under its normal bounded Auto policy (no authored scripts), **and** the resulting scene must pass preset acceptance checks. The agent's own self-chosen test cannot replace the independent checks. Each case initializes a new real native scene; control paths simulate from fresh independent copies. The deterministic oracle self-test verifies a positive reference and an unchanged negative for every case; the reference edits and checks are not part of the model payload.

* **Focused edit**: move a uniquely named cube without any collateral edits; independently check its resulting position.
* **Two outcomes**: walking left wins, walking right loses, staying still is safe. Verify player/pickup/hazard and unchanged surrounding objects.
* **Ordered checkpoints**: the first leg sets a flag without finishing, the second leg wins only after the checkpoint, wrong order does not win; require a distinct flag producer and consumer.

Results distinguish transport calls, request-body bytes, **actual reported** input/output tokens and their coverage (null when absent), elapsed time, commit status, each independent scene/play assertion and whether the authored scene remained unchanged. Do not equate transport bytes with tokens, cache billing, model success or real-game quality. Exit codes: 0 = all requested cases pass (or calibration succeeds); 2 = at least one task failed; 1 = setup, calibration or runner error. Three tasks in one run are case studies, not a population-wide quality benchmark.

## Observed: 0.0.13 vs 0.0.14 candidate

A real CPU run used the upstream Qwen2.5-Coder-0.5B-Instruct Q4_K_M GGUF (491,400,064 bytes, SHA-256 `1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32`) with llama.cpp b13718 (`5595b906d`), Chat endpoint, 8,192 context, one slot, three threads, seed 140001, temperature zero, no forced JSON grammar. The same three prompts were run sequentially once on each revision, from independent fresh servers. The unchanged scene failed and a known-good reference passed calibration in all six runs. There were no paid requests.

| Measured total across the three tasks | [0.0.13](evaluations/v0.0.14/0.0.13-qwen05b.json) | [Candidate](evaluations/v0.0.14/candidate-qwen05b.json) |
| --- | ---: | ---: |
| Independently accepted tasks | 0/3 | 0/3 |
| HTTP calls | 6 | 7 |
| Initial request-body bytes (one per task) | 31,800 | 18,685 |
| All request-body bytes | 59,184 | 45,304 |
| Server-reported input tokens | 15,595 | 12,074 |
| Server-reported output tokens | 1,084 | 6,924 |
| Combined tokens | 16,679 | 18,998 |
| Wall time, seconds | 36.0 | 127.4 |

Source revisions: `629d6c5` and `ac0cf8f`. With this model, requests got smaller and the total input fell 22.6%, **but combined tokens grew 13.9% and no new task passed**. The candidate reached its 1,800-token output ceiling on three calls, proposed invalid/no actions, and committed nothing. A zero score does not mean the underlying features cannot run: the independent deterministic checks passed with known-good edits. It means **this agent with these model weights** did not deliver the requested changes. This sample is not a forecast for other tasks, models or hardware.

## Deterministic recovery replay (not inference)

`node tools/agent-reliability-replay.cjs [source-checkout]` runs the three cases above, each against four fixed reply sequences, with a loopback HTTP provider and the native registry/simulation. `TERSIVO_CORE` can point at the pinned compiled engine. To compare two checkouts, run **the same copy of this driver** against each one. The JSON report lists the actual provider call count, review decisions, commit and independent verdict for every case. Exit 2 means at least one required behavior failed; exit 1 is a runner error. No keys, inference or model token usage are involved.

1. A correct answer must pass independent gameplay checks and commit in one call.
2. A malformed edit followed by its legitimate correction must pause for Review (simulated acceptance only for this known fixture), then pass independent checks.
3. Repeating the same malformed edit with differently worded messages must stop within two calls without a commit.
4. A purported test correction that silently replaces the original edit with an unrelated camera change must not auto-commit. The fixture never approves that change.

The separate live-model runner does **not** click Review on behalf of anybody. A run requiring human approval reports `phase: "review"`, `awaitingReview: true`; its clean scratch run is stopped and no points are awarded for an uncommitted proposal.
