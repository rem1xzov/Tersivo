# Tersivo 0.0.8 verification

- The compact editor was exercised in the real Chromium/WebGL renderer with an isolated WASM scene at 1440×900 (EN) and 940×600 (RU). Regression gates also cover language and update controls independent of the model settings, keyboard vs pointer focus, and adding/removing object components. The gallery is a renderer screenshot of the shipped Windward Station sample, not a native Windows desktop capture.
- The official Codex 0.180.0 CLI performed metadata-only MCP handshakes in a disposable local profile; no account or model was used. The workflow additionally gates publication on an independent packaged Windows editor/CLI handshake. The first 0.0.8 candidate passed the desktop jobs but did **not** boot the Android emulator (AVD discovery). The revised Android gate checks that the emulator sees the same AVD it just created, then requires actual install, WebGL, win and restart. See the run for this revision, not the earlier desktop passes, for final release status.

- On the integrated checkout, the build, existing core and viewport suites, new spatial/project/graphics/mobile checks, and 1440×900/940×600 workbench check passed. The layout test explicitly selects the test character before measuring the inspector: the editor no longer guesses which object you want to edit. The SDK was rebuilt from the unchanged public Estella pin. Local WASM came from the official v0.0.7 Linux tarball, SHA-256 `a3d1687e1d0ae1966097ea82d953bbe2a83c23643c0e99b97366a7cf41d8d25f`; the release pipeline separately rebuilds C++ from source.
- Real C++/WASM entities and independently composed world transforms were compared for rotation, nested scale, AABBs and relations, including unknown geometry. The object-scoped provider test uses a loopback fixture, not a live paid model. It rejects edits to a neighbor and stale approvals after a selection change. In one synthetic 400-script scene the focused UTF-8 snippet was 2,255 bytes; that is not a token count or a claim that every scene saves the same amount.
- Graph, route simulation, explicit review and atomic changes were tested with a 3D→2D project. Rejected, failed or stale edits did not change it; Undo preserved unrelated work. The original Field Kit models include importable glTFs. A real WebGL export animated clips and issued particles and an audio cue on collection. The test did not require a cloud asset service.
- Actual local Android debug packages for RailRunner (2D) and Keygate (3D) were linked, DEX-compiled and signed with temporary keys. The checks inspected their package contents, signatures and manifest, including the absence of an Internet permission. A touch-capable Chromium session played each exported WebGL game to its win and restarted it. These desktop-browser tests are **not** tests on an Android device.
- The [0.0.8 release workflow](https://github.com/rem1xzov/Tersivo/actions/workflows/desktop-preview.yml?query=branch%3Arelease%2Fv0.0.8) gates stable publication on the actual installed Windows and Linux editor packages and the same hosted-runner RailRunner APK that is attached to the Release. Its API 35 emulator must install the APK, render WebGL2, win by touch and restart. Local APK hashes can differ from release assets because the development keys are freshly generated. No physical-phone or publisher/store-signing claim is made.

# Tersivo 0.0.7 verification

- Local Linux: `npm run build`, `npm run test:core`, `CHROME_EXECUTABLE=... npm run test:viewport`, and `CHROME_EXECUTABLE=... node tests/workbench-test.cjs` passed on the integrated source. This includes all older regression sets and both actual exported games, not just parsing a sample.
- The autonomous regression uses real native C++/WASM entities and fixed-step gameplay. A deterministic loopback provider first makes an unreachable pickup, receives the failed test result, repairs the pickup, then passes the same test. Undo restores the original scene. Transport/state tests exercise all three provider formats, cancellation and authorization. This is not a benchmark of any commercial model.
- In actual Chromium: TwinBeacons started, won the first level, switched and decoded the embedded WAV, resumed the second level after reload, paused, and won. RailRunner rendered a side-view WebGL frame, collected all three items, won, restarted and made zero external network requests. Separate tests check the editor panels in English/Russian, idle drawing and reduced-motion behavior.
- Plugins: the offline helper created fresh 2D and 3D files without the editor, refused to overwrite an existing one, and both customized projects were then loaded into the real Project/WASM registry and played to a win. Both live launcher configurations were exercised on stdio transports with a fixture editor. Real Codex/Claude client install and metadata-handshake checks were performed in disposable profiles without model accounts or model prompts; installability is not a claim about a particular LLM's success at building games.
- SDK built from pinned Estella `abb658683ac4c51c2e27b3647b847e263953526b`; local C++ WASM reused from the checksum-verified unchanged official release (digest documented below). Linux and Windows CI are the native release gate, not substitutes for the local web tests: CI rebuilds the pinned C++ source, opens the shipped projects, verifies actual editor and export paths, and emits checksums before publishing. See the [CI runs for the release branch](https://github.com/rem1xzov/Tersivo/actions/workflows/desktop-preview.yml?query=branch%3Arelease%2Fv0.0.7) for their current status.

# Tersivo 0.0.6 verification

- Linux developer checks used the unchanged public Estella commit `abb658683ac4c51c2e27b3647b847e263953526b`, a freshly built TypeScript SDK, and the stripped WASM from the checksum-verified official 0.0.5 archive (WASM SHA-256 `6f6dfdaa02c1d6a2a0a93a1c47f9d290fbae610329c3bfb95498c220a655ca8e`). Desktop CI independently recompiles the C++ core from source before packaging Windows and Linux.
- In the actual Chromium-rendered workbench, both English and Russian were checked at 1440 × 900 and 940 × 600. Unit tests cover precise error/repair states, not connection claims for proprietary agents. Native gates exercise real MCP via a separate stdio process, Windows updater download integrity (without installing the test binary), and a packaged UI in both operating systems. See the [release workflow](.github/workflows/desktop-preview.yml) for the commands.
- Real local-model check: Qwen2.5-0.5B-Instruct on CPU via llama.cpp, one prompt in Russian, no subscription or paid API. The actual editor displayed the model response and proposed 11 actions; applying the plan created 11 entities in the actual WASM scene. The screenshots were captured from the Chromium-rendered workbench with a local IPC adapter into the production handlers, **not** from a native desktop window. The model answered in English and the resulting scene contained two hazards although the user asked for one. The example demonstrates a real response and executable plan, not perfect instruction following.

# Tersivo 0.0.5 verification

- Built the SDK from the pinned public engine submodule and its C++ WASM in Release mode on x86-64 Linux. The build finished all 111 Ninja steps without the private editor or Spine. The combined editor, MCP and player bundles passed the build.
- `npm run test:core` covers both generator formats, checkpoint order and reset, legacy collectibles, QuickJS, playtest isolation and assertions, edit bounds, scene revisions, viewport caching, and Linux platform/credential behavior through isolated fixtures.
- A real headless Chrome for Testing ran the exported HTML5 key-and-exit game with keyboard input. Separately, `npm run test:viewport` loaded the actual editor renderer with a fixture supplying its IPC state. Selection, transforms, orbit, play, objective HUD and stop passed. One idle probe had 5 version polls, 0 full snapshots and 0 WebGL clears. These are fixture observations, not claims about frame rates on user hardware.
- On a controlled 500-object scene, the provider context serialized to 9,498 UTF-8 bytes versus 112,231 bytes for the earlier full scene. Bytes are not tokens or a model-quality benchmark. A real compiled C++ WASM scene also exercised batch edits and undo.
- Browser checks do not substitute for launching an installed native editor. [Desktop preview CI](.github/workflows/desktop-preview.yml) separately packages and tests on Windows and Ubuntu, and only publishes a preview if both native jobs pass.

# Tersivo 0.0.4

The Windows package passed the game test. The regression suite also exercised MCP movement and jumping, creation, scene persistence, undo, rigid body contacts, GLB and GLTF loading and local protocol fixtures. Game tests reject invalid TypeScript and interrupt an infinite loop. A typed script animated a pickup. The editor, Chrome and Windows game all reached the win condition. R reset each exported game.

- Run `npm test` with the editor closed. Run `npm run test:game` with Chrome installed. Set TERSIVO_EXE to the packaged executable to test distribution builds. Each export test creates a fresh game directory under the temporary folder.
- With TEST_CONNECT=1 the game test registers the bridge with temporary CODEX_HOME and XDG_CONFIG_HOME directories. Codex registration was verified by checking the generated TOML. With OPENCODE_EXE set, OpenCode reported Tersivo connected. Claude Code was not installed or tested.
- A real local Qwen2.5-1.5B-Instruct Q4_K_M model via llama.cpp answered the Russian request shown below. The model chose parameters. Tersivo generated a 12-action plan and applied it after review. tools/demo.cjs expects that server on 127.0.0.1 port 18849 and writes the Orbit project and both exports. Model weights and the server are not bundled. The resulting Windows and HTML games each progressed from 0/6 to 1/6 and restarted.
- The previous debug WASM included local build paths. Installers for 0.0.2 and 0.0.3 have been withdrawn. The new release uses a Release build with path remapping. The extracted app archive, bridge and sample project and game data passed local username checks in ASCII and UTF-16. The build rejects local path matches in its output.

![Waiting](docs/screenshots/waiting.png) ![Qwen answer](docs/screenshots/answer.png)

![Generated game](docs/screenshots/agent-game.png)

## Earlier releases

# Tersivo 0.0.3

The Windows package passed the existing integration suite and features.cjs. The test generates an icosahedron GLB and a torus GLTF with a separate BIN buffer. It imports both models, assigns the Tersivo PNG as a cube texture, groups the models, sets materials and directional lighting through MCP and saves a portable example. After New and Open, all three resources and group relationships remained. Visual inspection confirmed both meshes and the logo texture. During Play the dynamic sphere fell from Y=3 to Y=0.499998. Contact IDs included the floor and sphere. Stop restored Y=3. The console reported no errors.

![Imported models after reopening](docs/screenshots/gallery.png)

The seven-size ICO is generated from logo.svg. Windows icon extraction confirmed the custom mark on both the packaged Tersivo executable and the NSIS installer. The app is unsigned.

# Tersivo 0.0.2

The packaged Windows app passed the Electron and MCP integration test. The C++ registry reported four entities, then five after creation. Delete, undo and redo restored the expected counts. The saved cube survived reload, Play advanced 42 frames and Stop restored rotation. The screenshots below are from the new UI. A local HTTP test fixture exercised the three provider formats, authentication headers, plan review, application and undo. The test saved and removed a temporary credential through Windows Credential Manager. No paid provider or external harness was used.

## 0.0.1 baseline

# Windows verification

The downloaded archive had no Git metadata. Its package version was 0.137.0. Git blob hashes for package.json and sdk/src/ecs/world.ts matched the pinned master revision. The engine is referenced without copying its history into this repository.

- pnpm 12 installed dependencies but the prepare hook failed outside Git on Windows. The SDK worker build, Rolldown and Rollup completed when run directly. Rollup reported empty chunks for some optional effects.
- Initial native CMake configuration failed without a system C/C++ toolchain. The stock SDK test bootstrap required emcc even with SDK_TEST_MODE=no-wasm.
- Initial engine Vitest run with 1–4 workers reported 2,369 passed, 22 failed, 74 skipped and one unhandled error. 75 test files failed, including collection failures. Missing compiler/core, missing packages and SDK resolution during build affected this run.
- A separate isolated SDK run without global setup passed 98 world tests and skipped 17. Two lifetime suites required the absent WASM file.
- The upstream ecs-basics startup system spawned entity 1 with Spawner interval 0.8 via CommandsInstance. This covers startup only.
- Tersivo E2E passed. The agent changed the cube X from 0 to 0.75, Save wrote a real temporary project, New reset X, Open restored X. Play advanced 40 frames in the first run. Stop restored rotation. The error list was empty. Visual inspection confirmed the lit cube, floor, shadow, grid and camera change. NSIS packaging succeeded. The unpacked Windows executable returned four entities. Installation and a version-to-version update remain untested.

### Before MCP edit
![Before](docs/screenshots/before.png)
### After reload
![After](docs/screenshots/editor.png)
### During Play
![Playback](docs/screenshots/play.png)

## C++ and WebAssembly follow-up

With Emscripten 5.0.0, GLM e7970a8b26732f1b0df9690f7180546f8c30e48e, CMake 3.31.6 and Ninja 1.13.2, the stock esengine_sdk target completed all 111 steps. Debug output included a 79,963,393-byte WASM file. The compiler emitted warnings. No upstream source patch was required. Optional modules including Spine and physics were disabled or absent.

The full ecs-basics entry point ran headless for 120 ticks with the C++ registry. It produced three live entities. The three SDK suites above then passed 115/115 under the original global setup. This targeted rerun does not resolve the initial pipeline failures.

To repeat after the SDK build, put CMake, Ninja and Python on PATH. From the Tersivo repository use PowerShell with a Git checkout of the engine.

```powershell
cd engine
git submodule update --init tools/emsdk third_party/glm
node build-tools/toolchain/setup-emsdk.js
. ./tools/emsdk/emsdk_env.ps1
emcmake.bat cmake -S . -B build/wasm/web -G Ninja -DES_BUILD_WEB=ON -DES_ENABLE_SPINE=OFF -DES_BUILD_TESTS=OFF -DCMAKE_BUILD_TYPE=Debug
cmake --build build/wasm/web --target esengine_sdk -j 6
$env:ESENGINE_WASM_DIR="$pwd/build/wasm/web/sdk"
cd sdk
node ../node_modules/vitest/vitest.mjs run --maxWorkers=3 --minWorkers=1 tests/commands-world-lifetime.test.ts tests/despawn-world-lifetime.test.ts tests/world.test.ts
cd ../..
node tools/headless.cjs
```

## 0.0.9 regression checks

`node --test tests/chat-memory-test.cjs` covers storage, save/reopen, independent project/chat identity, bounded history, redaction and actual localhost Chat/Anthropic/Responses fixture requests. `tests/chat-editor-e2e.cjs` runs in the packaged editor gate. `tools/agent-chat-test.cjs` exercises the shipped Chromium renderer at 1440×900 EN and 940×600 RU with real project/WASM scene data, test IPC and deterministic provider responses. `tools/world-kit-test.cjs` tests actual embedded assets and transactional placement/save/reopen/undo; `tools/world-kit-browser-test.cjs` verifies the actual editable and offline exported WebGL scene, with no network. `tests/mcp-verification-test.cjs` covers the shipped localized dialog with fixture IPC. The README gallery is the actual Willow Crossing editor, generated by `TERSIVO_WORLD_SHOTS=<dir> node tools/world-kit-browser-test.cjs`. These local tests do not represent a live billable DeepSeek request or a user's own PC; the release workflow separately requires the native Windows MCP check and Android emulator gameplay.
