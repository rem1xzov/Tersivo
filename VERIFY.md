# Windows verification

The downloaded archive had no Git metadata. Its package version was 0.137.0. Git blob hashes for package.json and sdk/src/ecs/world.ts matched the pinned master revision. The engine is referenced without copying its history into this repository.

- pnpm 12 installed dependencies but the prepare hook failed outside Git on Windows. The SDK worker build, Rolldown and Rollup completed when run directly. Rollup reported empty chunks for some optional effects.
- Initial native CMake configuration failed without a system C/C++ toolchain. The stock SDK test bootstrap required emcc even with SDK_TEST_MODE=no-wasm.
- Initial engine Vitest run with 1–4 workers reported 2,369 passed, 22 failed, 74 skipped and one unhandled error. 75 test files failed, including collection failures. Missing compiler/core, missing packages and SDK resolution during build affected this run.
- A separate isolated SDK run without global setup passed 98 world tests and skipped 17. Two lifetime suites required the absent WASM file.
- The upstream ecs-basics startup system spawned entity 1 with Spawner interval 0.8 via CommandsInstance. This covers startup only.
- Tersivo E2E passed. The agent changed the cube X from 0 to 0.75, Save wrote a real temporary project, New reset X, Open restored X. Play advanced 40 frames in the first run. Stop restored rotation. The error list was empty. Visual inspection confirmed the lit cube, floor, shadow, grid and camera change. NSIS packaging succeeded. The unpacked Windows executable returned four entities. Installation and a version-to-version update remain untested.

### Before MCP edit
![Before](before.png)
### After reload
![After](editor.png)
### During Play
![Playback](play.png)
