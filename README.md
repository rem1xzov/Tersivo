<img src="assets/logo.svg" width="72" alt="Tersivo logo">

# Tersivo 0.0.13

*Build worlds. Bring your own AI.*

A local Windows and Linux scene editor for people and text agents. The TypeScript ECS connects directly to the Estella C++ registry compiled to WebAssembly. It owns entity lifetimes and transform components. Three.js draws the viewport. The upstream C++ and C sources are pinned as a Git submodule.

![Willow Crossing open in Tersivo, with the hierarchy, 3D viewport, inspector and project assets visible](docs/screenshots/gallery.png)

*Willow Crossing sample in the actual editor renderer. [How the screenshot and release were verified](VERIFY.md).*

## Get started

**New in 0.0.13:** common scene edit contracts, a shared MCP registry, provider transport and world transforms; general game planning, local object history, selected-object components and reusable gameplay rules. New cubes stay still unless a Spin component is added; legacy scenes migrate automatically. [Architecture release notes](docs/release-notes.md) · [Scene contract](docs/scene-edit-contract.md) · [Object history](docs/object-history.md) · [Gameplay rules](docs/gameplay-rules.md).

**New in 0.0.12:** generate editable seeded 3D terrain, lake, roads, biomes and collidable catalog models; author NPC patrols, dialogue and chained quests; use a typed script editor with local diagnostics, object snapshots and next-frame messages; and let the local agent plan 2–3 reviewed stages with fixed checkpoint tests and one Undo. Try the editable [Bramblehaven](samples/Bramblehaven.tersivo) village, an authored offline RPG demonstrating these features. [World generation](docs/world-generation.md) · [NPC and quests](docs/npc-navigation.md) · [Script API](docs/game-scripts.md) · [Adaptive agent](docs/autonomous-agent.md) · [Bramblehaven walkthrough](docs/bramblehaven.md). Previous [Mosslight Post](samples/MosslightPost.tersivo), 2D and RPG features remain available.

[Windows x64 and Linux x86-64 downloads](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.13) · [Linux setup](docs/linux.md) · [Release notes](docs/release-notes.md).

**Find your way around.** Select an object in **Hierarchy** or the viewport. The **Inspector** shows its basic properties and the components it already uses. Choose **Add Component** to attach/configure optional behavior: a fresh cube does not need a door or trigger editor. Open the editor's **Settings** from the toolbar (or press **Ctrl+,**) to switch English/Русский or check for updates. Model/provider settings are separate. Keyboard focus stays visible without a glowing ring on ordinary mouse clicks.

**Object and project tasks:** select an object and ask your model for a change limited to that object, its listed direct children and new children. For example, select a cube named Window, choose the selected-object task and ask for red curtains. Inspect the proposed geometry and apply it; the agent doesn't need a screenshot. For multi-level edits choose the project task and review the proposed levels, links and changes before applying. Try the editable [Windward Station](samples/WindwardStation.tersivo) for the new model kit and effects, or the [RailRunner Android demo](https://github.com/rem1xzov/Tersivo/releases/download/v0.0.13/RailRunner-Android-debug.apk) to play a game on a phone. The demo APK is a game, not a mobile editor.

[Selected object & spatial JSON](docs/spatial-harness.md) · [Project agent](docs/project-agent.md) · [Field Kit](docs/STUDIO-KIT.md) · [Android SDK setup](docs/android-games.md).

**[Быстрый старт на русском](docs/start-ru.md).** Open [RailRunner](samples/RailRunner.tersivo) for a [side-scrolling game](docs/2d.md) (A/D + Space), or [TwinBeacons](samples/TwinBeacons.tersivo) for a [two-level campaign](docs/projects.md) with a menu and local checkpoint. These are editable projects, not screenshots. Export HTML5 to play them outside the editor.

Try **Auto · build and test** with your own provider: ask for a change and an observable gameplay goal, review the edits and test, then approve. The editor runs it on a copy, allows bounded repairs, and commits only when the original test passes. You can stop, inspect attempts and undo the result. [Built-in agent behavior and limits](docs/autonomous-agent.md). For external clients, see the [Codex and Claude Code installation commands](plugins/tersivo/README.md) or use the Tersivo plugin archive attached to the release rather than entering their credentials into Tersivo. With the editor closed, the plugin can create a **new** 2D or 3D project file in the chosen workspace; live MCP edits require the editor to be open.

Open [BatteryVault.tersivo](samples/BatteryVault.tersivo) for a timed level: collect two cells to unlock the exit. For a smaller example, open [Keygate.tersivo](samples/Keygate.tersivo) and press **Play**. Try the blue gate first, then find the golden key and return. This level uses [gameplay triggers](docs/gameplay-triggers.md), not collectibles. To edit or test it with a text-only agent, see the [MCP guide](HARNESS.md). The editor and this sample run locally; no AI account is needed.

## Run on Windows x64

Download the installer from [Releases](https://github.com/rem1xzov/Tersivo/releases). The installer is unsigned. Windows may warn about the unknown publisher. The editor checks this repository for stable updates. On Windows, **Update and restart** downloads, verifies, installs and relaunches in one click on a saved, stopped project. If you resume work, installation waits for a new confirmation. Linux shows the new version and opens the official release for manual installation. Offline editing does not require an account.

New starts a floor, cube, camera and directional light. Select an entity in Hierarchy, edit XYZ fields and press Enter. Drag in the viewport to orbit, right drag to pan and scroll to zoom. Save writes one JSON .tersivo project, including its levels, prefabs and embedded assets. Open loads it. Keep a backup before saving older projects in this version. Save before closing the window. Play uses the last scene camera or an opted-in character controller. New meshes stay still until you add Spin. Imported legacy cubes that used to rotate keep their preview rotation. Stop restores edit transforms and all run-local changes.

Select a mesh in the viewport. W, E and R switch between translation, rotation and scaling. F focuses the selection. Delete removes an object. Ctrl+Z and Ctrl+Y navigate up to 40 edits. Ctrl+S saves.

## Make and export a game

Try the exported [HTML5 game](https://github.com/rem1xzov/Tersivo/releases/download/v0.0.4/Orbit-HTML5.zip) or [Windows game](https://github.com/rem1xzov/Tersivo/releases/download/v0.0.4/Orbit-Windows.zip). Extract before launching.

Open [Orbit.tersivo](https://github.com/rem1xzov/Tersivo/releases/download/v0.0.4/Orbit.tersivo) or build your own scene. Click Assets to add a primitive, reuse an imported model or assign a texture to the selection. Choose a root mesh and set Game role to Player. Set other meshes to Pickup or Hazard. Only one player is supported. WASD moves along world axes, Space jumps. Collect all pickups to win. A hazard or a fall below Y = -6 ends the round. Player bodies are dynamic and use fixed rotation. Pickups and hazards use distance checks. Keep hazards clear of the starting position.

Select Add TypeScript on a nonphysical object. Supply a function body that runs once per frame. For example, animate a pickup with this script.

```ts
const amplitude: number = 0.18
self.p[1] = 0.65 + amplitude * Math.sin(time * 3)
self.r[1] += 60 * dt
```

The mutable XYZ arrays are self.p, self.r and self.s. dt and time are in seconds. keys contains the active keyboard codes. Sucrase strips types for runtime; the editor’s explicit Check script runs the local TypeScript compiler against bounded virtual game API declarations and a separate isolated first-frame runtime check. QuickJS runs scripts in a separate WASM context with a memory limit and interrupt timer. No imports, filesystem or networking APIs. Up to 32 scripts, 8,000 characters each. The bounded `game` API exposes health, inventory, events, spawn/removal and outcome operations. Runtime data is level-local. Use trusted projects and review generated scripts. See [RPG and script API](docs/gameplay-rpg.md).

Stop playback and select Export. Android project writes an offline WebView game project; Android debug APK additionally requires JDK 17+ and Android SDK Platform 35 / Build Tools 35.0.0 on the exporting desktop. The debug package uses a temporary development key; use your own signing identity and release configuration to distribute store updates. HTML5 writes a local index.html with an embedded player. Windows EXE writes Game.exe **and required runtime files**. Distribute the complete folder including notices. Both use the same TypeScript simulation, QuickJS, Three.js and cannon-es. Export bundles the project’s levels and referenced assets, and does not ship the editor, API credentials or MCP server. Assets referenced by the project and source scripts are readable. R restarts an exported game.

![Orbit in Play](docs/screenshots/agent-game.png)

## Models, materials and simulation

Open [Gallery.tersivo](https://github.com/rem1xzov/Tersivo/releases/download/v0.0.3/Gallery.tersivo) for the example shown above. Play drops the sphere onto the floor. Stop restores its original position.

- Import GLB / GLTF reads glTF 2.0 models. For .gltf keep relative BIN, PNG and JPEG files inside the model directory. Use embedded resources for GLB. External URLs, Draco and KTX2 are unsupported. Compatible embedded animation clips can play in the editor and exports; this is not a timeline editor or an animation retargeter. Import trusted files only. The project embeds its library, including unused imports. Each import is limited to 48 MiB before encoding. The library has a 140 MB encoded limit.
- Select a mesh. Scroll in Inspector for color, roughness, metallic factor and PNG/JPEG textures. A model retains its original materials until you override them. Overrides apply across the imported mesh hierarchy. Textures require UVs.
- Add a Group and choose it as Parent on each child. Transforms become local. Deleting a parent moves its children to the scene root with unchanged local values. IDs persist in saved files. Up to 64 ancestor levels are supported.
- Light supports directional, ambient and point lighting with adjustable color and intensity. Directional shadows aim at the origin. A hemisphere fill is always present.
- Set Physics to Static or Dynamic on a root mesh. Floor defaults to Static. Adjust mass and bounce. cannon-es runs at 120 Hz during Play with gravity of 9.81 units/s². Spheres use their largest radius. Other bodies use centered unit boxes scaled by the object transform, including imported models. Opt-in compound box, sphere and capsule colliders allow manually shaped obstacles and openings. No automatic triangle-mesh colliders, nested rigid bodies or continuous collision detection. Fast objects can tunnel. Use the optional Spin component for rotation on a nonphysical mesh.
- The editor reads earlier project files. Use a copy when upgrading. Older versions do not preserve embedded resources.

## Scene agent

In addition to the autonomous mode above, two manual modes are available:

**Generate game** now sends the brief and a compact summary of the existing scene. Your model proposes up to 25 declarative edits using the same scene tools as the editor: it can build a goal, NPC dialogue, a quest or a timed challenge without fitting the idea to a collection layout. It cannot delete or replace the scene, write scripts, or run the game. Results are constrained by engine capabilities and model quality; validation is not a playthrough. Edits use normal Review/Auto and Undo. For the original ring, cross, zigzag and ordered route generators, select **Starter template (replace scene)** instead; replacing the scene always requires review even with Auto enabled. A single Undo restores the previous scene. See the [agent guide](HARNESS.md) for what the selected provider receives.

![Waiting for a local model](docs/screenshots/waiting.png) ![Qwen reply](docs/screenshots/answer.png)


Click the model button in Scene agent. Pick DeepSeek, Qwen, OpenAI, Anthropic, Gemini, Kimi, GLM or Custom. Confirm the full request URL and model identifier with your provider. Defaults are editable examples and depend on region and account access. For Qwen use the endpoint assigned to your workspace. ChatGPT subscriptions are separate from API access.

![Model connection](docs/screenshots/settings.png)

The three supported protocols are OpenAI Chat Completions, OpenAI Responses and Anthropic Messages. Compatible gateways can route to other models. Use HTTPS or a loopback HTTP endpoint. Keys are stored per model profile in Windows Credential Manager or the Linux desktop Secret Service. Remove key removes only the selected entry. Never put secrets in a URL. Model settings are stored locally. Review proposed changes, or enable Auto for validated current-scene plans. Project-wide changes and separately authorized script operations still require review. The model has no shell or file access. Plans are limited to 25 actions, and a scene edit invalidates pending plans. Small local models may need explicit JSON instructions.

## Build from source

For Linux, use the [native Linux build instructions](docs/linux.md). The steps below are for Windows.

Use Windows PowerShell, Git, Node 24, npm, pnpm, Python, CMake and Ninja. Initialize the engine and only the nested modules named below. Nested upstream repositories include separately licensed runtimes and a private editor.

```powershell
git clone https://github.com/rem1xzov/Tersivo.git
cd Tersivo
git submodule update --init --depth 1 engine
cd engine
pnpm install --frozen-lockfile --ignore-scripts
git submodule update --init tools/emsdk third_party/glm
node build-tools/toolchain/setup-emsdk.js
. ./tools/emsdk/emsdk_env.ps1
$remap="-ffile-prefix-map=$($pwd.Path.Replace('\','/'))=. -ffile-prefix-map=$($pwd.Path)=."
emcmake.bat cmake -S . -B build/wasm/public -G Ninja -DES_BUILD_WEB=ON -DES_ENABLE_SPINE=OFF -DES_BUILD_TESTS=OFF -DCMAKE_BUILD_TYPE=Release "-DCMAKE_CXX_FLAGS=$remap" "-DCMAKE_C_FLAGS=$remap"
cmake --build build/wasm/public --target esengine_sdk -j 6
cd sdk
node scripts/build-worker.mjs
.\node_modules\.bin\rolldown.cmd -c
node node_modules/rollup/dist/bin/rollup -c
cd ../..
npm ci
npm run build
npm start
```

For an unpacked SDK checkout set `$env:TERSIVO_CORE` to its root before building. Close existing Tersivo instances before `npm test`. The test uses Playwright, Electron and a stdio MCP client. It replaces only the two native file pickers with a temporary path and writes screenshots under `test-artifacts/`. Run `node tools/example.cjs` for the upstream ecs-basics setup system in isolation. Run `npm run pack` for the NSIS installer. Publish the installer, matching blockmap and latest.yml together in a stable GitHub release tagged vX.Y.Z. Use the filenames in latest.yml.

## Agent connection

[Connect a client step by step](docs/connecting-clients.md). The editor now distinguishes three different things: a working bridge, a saved registration, and a real external client handshake. Running a local self-check does not mark Claude Code, Codex or OpenCode as connected.

Open Connect MCP and click Test connection. Tersivo starts a local stdio client, lists tools and reads live scene state through the bridge. Node 24 is required. Choose Codex or Claude Code to register with an installed native CLI, or OpenCode to add a local entry to its user JSON/JSONC settings. Restart the client to load changes. Existing entries are preserved. For other stdio clients, Copy config generates the correct path for your machine. Keep Tersivo open while using the client. Only connect trusted clients. Clients may inspect scripts and edit the active project.

![MCP verification](docs/screenshots/mcp.png)

See [the harness guide](HARNESS.md) for the additional `scene_query`, `apply_batch`, and `playtest` tools.

| Tool | Input and effect |
| --- | --- |
| state | {} returns project name, dirty flag, playback frame, objects and errors |
| create | {"kind":"Sphere","p":[2,0.5,0]} returns an entity id |
| set | {"id":2,"p":[0.75,0.75,0],"r":[0,30,0],"s":[1,1,1]} edits selected fields |
| play / stop | {} starts or restores the preview |
| delete | {"id":2} removes one entity |
| undo / redo | {} restores an edit snapshot |
| history_query | {"revision":17,"prompt":"restore #12"} previews a local history candidate without modifying the scene |
| assets | {} returns resource names, UUIDs and types |
| input | {"keys":["KeyD","Space"]} holds keys in Play. Send an empty array to release. |
| collisions | {} returns up to 16 recent contact ID pairs during Play |
| errors | {} returns the last ten errors |

Kinds are Cube, Sphere, Floor, Camera, Light, Group and Model. Both agent plans and MCP create/set accept role, speed, script, name, parent (ID or null), color (#rrggbb), metalness, roughness, texture (UUID or null), intensity, light, body, mass and bounce. Use asset with a model UUID to instantiate an existing import. The model receives asset metadata and recent collisions. Binary assets stay local. Rotation uses degrees in YXZ order. IDs are local to the active world. Read state after opening a file. External project-file requests require human approval and use native local file dialogs; clients cannot choose arbitrary paths.

## Repository layout

| Directory | Contents |
| --- | --- |
| `src/` | TypeScript editor, game runtime, agent, MCP, styles and native helpers |
| `engine/` | Pinned upstream C++ / WASM engine submodule (Apache-2.0) |
| `assets/` | Original logo and procedural model packs |
| `samples/` | Editable example games |
| `plugins/` | Codex/Claude plugin and standalone MCP bridge |
| `tests/` | Unit, integration and editor regression tests |
| `tools/` | Build, packaging, asset generation and platform smoke scripts |
| `docs/` | Guides, release notes and screenshots |
| `.github/` | Native Windows, Linux and Android CI |

Run the existing `npm run build`, `npm start`, `npm run test:core` and `npm run test:viewport` commands from the repository root. The root keeps the Electron entry HTML/preload, manifests and licenses. Generated `out/`, `dist/`, `test-artifacts/` and `release-assets/` are ignored. Maintenance branches run the same platform checks without publishing or changing the updater feed.

## Architecture and limits

- src/scene.ts owns a World backed by a C++ Registry and native Transform components. Editor IDs, names and Euler angles remain in TypeScript. src/main.ts shares that world between Electron IPC and a loopback service. src/view.ts renders snapshots. src/mcp.ts adapts stdio requests to the running editor via a random bearer token under the current user profile. Only connect trusted clients running as your user.
- A project has up to 24 levels, 2,000 objects per level and 10,000 objects overall. There is one active edit scene. Large projects are not automatically high-performance; use filtered, paginated queries for text clients. Side-view 2D uses sprites, atlas animation and a platformer collision grid. Camera scale and directional light rotation have no effect. Spin is a 3D component and pauses in 2D. Save before closing.
- Current limits include unsigned desktop installers, approximate colliders, no full mesh-aware spatial reasoning for imported models, and no general DCC or mobile editor.

## Origin and licenses

Tersivo code is [MIT](LICENSE). The bundled editor-only TypeScript compiler is Apache-2.0; its license and third-party notices are included. [Estella 0.137.0](https://github.com/esengine/estella/tree/abb658683ac4c51c2e27b3647b847e263953526b) is Apache-2.0. See [license](LICENSE-Apache-2.0) and [NOTICE](NOTICE). No upstream source files changed. The package includes the SDK subset and C++ WASM core. No private editor, Spine runtime, Spine assets or DragonBones modules are distributed. Lucide icons use ISC and MIT notices. QuickJS, Sucrase, cannon-es, Koffi, Three.js, Electron, electron-updater, Zod and the MCP TypeScript SDK use MIT licenses. See the bundled license files and Chromium notices. Recheck upstream third-party licenses before enabling optional modules.

[Verification notes](VERIFY.md)
