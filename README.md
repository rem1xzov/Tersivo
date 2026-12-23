# Tersivo 0.0.1

*Build worlds. Bring your own AI.*

A local Windows scene editor for people and text agents. The application uses the TypeScript ECS from the open Estella engine. Three.js draws the viewport. The upstream C++ and C sources are pinned as a Git submodule. This release does not load the native or WASM renderer.

![Tersivo editor](editor.png)

## Run on Windows x64

Download the installer from [Releases](https://github.com/rem1xzov/Tersivo/releases/latest). The installer is unsigned. Windows may warn about the unknown publisher. The packaged application checks this repository for stable updates at startup and every six hours, downloads updates automatically and installs on exit. This trusts the GitHub release publisher. The first upgrade still needs testing. Offline editing works without an account. Update errors can appear in the console.

New starts a floor, cube, camera and directional light. Select an entity in Hierarchy, edit XYZ fields and press Enter. Drag in the viewport to orbit, right drag to pan and scroll to zoom. Save writes one JSON .tersivo project. Open loads it. Save before closing the window. Play uses the last scene camera and rotates cubes. Stop restores edit transforms.

## Build from source

Use Windows PowerShell, Git, Node 24, npm and pnpm. Initialize only the top-level engine submodule. Nested upstream repositories include separately licensed runtimes and a private editor.

```powershell
git clone https://github.com/rem1xzov/Tersivo.git
cd Tersivo
git submodule update --init --depth 1 engine
cd engine
pnpm install --frozen-lockfile --ignore-scripts
cd sdk
node scripts/build-worker.mjs
.\node_modules\.bin\rolldown.cmd -c
node node_modules/rollup/dist/bin/rollup -c
cd ../..
npm ci
npm run build
npm start
```

For an unpacked SDK checkout set `$env:TERSIVO_CORE` to its root before building. Close existing Tersivo instances before `npm test`. The test uses Playwright, Electron and a stdio MCP client. It replaces only the two native file pickers with a temporary path and writes screenshots in the working directory. Run `node example.cjs` for the upstream ecs-basics setup system in isolation. Run `npm run pack` for the NSIS installer. Publish the installer, matching blockmap and latest.yml together in a stable GitHub release tagged vX.Y.Z. Use the filenames in latest.yml.

## Agent connection

Start the editor. Configure the local MCP client to run Node with the absolute path to the built bridge. For an installer-only setup download mcp.js from the release and use Node 24.

```json
{"mcpServers":{"tersivo":{"command":"node","args":["C:/Tools/Tersivo/mcp.js"]}}}
```

| Tool | Input and effect |
| --- | --- |
| state | {} returns project name, dirty flag, playback frame, objects and errors |
| create | {"kind":"Sphere","p":[2,0.5,0]} returns an entity id |
| set | {"id":2,"p":[0.75,0.75,0],"r":[0,30,0],"s":[1,1,1]} edits selected fields |
| play / stop | {} starts or restores the preview |
| errors | {} returns the last ten errors |

Kinds are Cube, Sphere, Floor, Camera and Light. Rotation uses degrees in YXZ order. IDs are local to the active world. Read state after opening a file. File operations stay in the UI.

## Architecture and limits

- scene.ts owns a World with one custom component per entity. main.ts shares that world between Electron IPC and a loopback service. view.ts renders snapshots. mcp.ts adapts stdio requests to the running editor via a random bearer token under the current Windows profile. Only connect trusted clients running as your user.
- A client can connect DeepSeek, Qwen or another model. There is no bundled model or provider login. Future in-app providers should read user keys from Windows Credential Manager through a main-process adapter. No keys belong in scene files or source.
- One flat scene, up to 2,000 objects. No delete, undo, scripts, physics, asset import or 2D authoring yet. Camera scale and directional light rotation have no effect. Full snapshots each frame suit small scenes.
- Next steps include signed releases and upgrade tests, incremental updates, undo, hierarchy editing, native/WASM rendering parity, 2D workflows and agent-controlled simulation steps.

## Origin and licenses

Tersivo code is [MIT](LICENSE). [Estella 0.137.0](https://github.com/esengine/estella/tree/abb658683ac4c51c2e27b3647b847e263953526b) is Apache-2.0. See [license](LICENSE-Apache-2.0) and [NOTICE](NOTICE). No upstream source files changed. The package includes a bundled subset of the SDK. No private editor, Spine runtime, Spine assets or DragonBones modules are distributed. Three.js, Electron, electron-updater, Zod and the MCP TypeScript SDK use MIT licenses. See the bundled license files and Chromium notices. Recheck upstream third-party licenses before enabling optional modules.

[Verification notes](VERIFY.md)
