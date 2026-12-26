# Tersivo 0.0.19 — Timeline, tilemap and profiler

- **Property timelines:** visual keyframes, state transitions on input/flag/end, bounded blending, local transforms on nonphysical visuals and animation of HUD widget opacity, offsets and scale. Scene and project data share the runtime sampler in editor Play and exports. A structured playtest checks state and property. Not skeletal editing or collider motion.
- **Layered 2D tilemaps:** brush, eraser, layer controls, up to 4 layers on a shared 32 × 32 grid, cardinal-neighbor procedural edges and collisions derived from solid layers. Existing single-layer maps still open. Bounded MCP tile windows; no user-supplied Wang atlas or infinite map.
- **Local Play profiler:** opt-in capture of visible viewport frame cadence, simulation, Cannon physics and QuickJS script wall times, hot script IDs, and labeled main-process/system memory. MCP reads compact measurements; nothing is sent to a provider automatically. Not GPU timing or exported-device performance.
- Existing linked prefabs, Undo/Redo, revision/review fences and offline exports remain. No server, login or telemetry.

[Timeline](https://github.com/rem1xzov/Tersivo/blob/v0.0.19/docs/timeline.md) · [2D maps](https://github.com/rem1xzov/Tersivo/blob/v0.0.19/docs/2d.md) · [Profiler](https://github.com/rem1xzov/Tersivo/blob/v0.0.19/docs/runtime-profiler.md) · [Previous release](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.18)

Windows x64 and Linux x86-64 are desktop builds. The Android debug APK is the RailRunner sample game. Check downloads against SHA256SUMS.
