# Local Play profiler

1. Run the scene with **Play**. Open **Window → Profiler** (or the Profiler dock tab), then choose **Record Play**. Nothing is collected until you do.
2. Exercise the part of the game you want to measure. The panel updates roughly every 750 ms. You can switch docks without ending the recording.
3. Choose **Finish recording** to flush the latest visible frames and freeze the report. Stopping Play or transitioning to another play level also ends a recording; a via-MCP stop can lose the last unflushed viewport batch. Starting a new recording replaces the previous one. Opening a different project or editable scene discards its report.

## What the numbers mean

- **Viewport FPS** = 1000 / mean interval between completed, visible editor viewport draws. A frame sample uses the animation-frame timestamp and is recorded only after the render call returns. This is not GPU execution time, refresh rate, exported-game FPS or an Android-device benchmark. No zero-valued FPS is invented if one or fewer frames were drawn. Time spent with the window hidden is not counted.
- **Frame p95** is the nearest-rank 95th percentile of those intervals (milliseconds). Both viewport and simulation metrics keep only their latest 180 observations, independently. A completed simulation step is not necessarily a displayed frame.
- **Simulation**: total wall time of a completed `Game.step`, including gameplay processing, but excluding scene writeback, editor rendering and any unfinished/throwing step. Physics time covers the physics step and its synchronization callback. Script time includes preparing the per-step QuickJS frame and the bridge work for each script invocation. The up to three displayed object IDs are ranked by cumulative invocation time (not including shared frame setup). These are elapsed times, not precise CPU attribution; a zero may be rounding or no work. Use the same scene, device and workload to compare captures.
- **Memory**: the editor’s main process reports RSS (resident process memory) and V8 heap used/total. The panel also shows system free/total RAM as reported by Node's OS API. OS free RAM is neither an allocation guarantee nor the amount the game can consume. These readings do not measure GPU/VRAM, single-scene allocation, renderer-process memory, or a memory leak. They are sampled at most once per second while reading, plus at start and finish. Unsupported readings are null.

## Agent use

MCP tool `runtime_profile {}` only reads the local report: `off`, `recording`, or `stopped`. It cannot start a measurement. It returns counts, statistics, level ID and hot script object IDs, not script source or a scene dump. No server, account, persistent project field, or telemetry is used. **Send report to chat** only inserts the compact report into a draft; review it before sending it to the provider you chose. Nothing is automatically sent to a model.
