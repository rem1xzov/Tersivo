# Tersivo 0.0.5 preview

- **Linux x86-64 editor** in AppImage and tar.gz form, alongside the Windows x64 installer. [Install and run on Linux](https://github.com/rem1xzov/Tersivo/blob/v0.0.5/docs/linux.md). Linux supports HTML5 game export; Windows EXE game export still requires Windows. Linux preview updates are manual.
- **Playable triggers**: enter or leave a zone, remember a flag, show an objective, and win or lose on a condition. Open the attached `Keygate.tersivo`, press Play, get the key and return to the exit. [Trigger authoring](https://github.com/rem1xzov/Tersivo/blob/v0.0.5/docs/gameplay-triggers.md).
- **Another game generator:** ask for a sequence such as key → switch → exit. The model proposes 2–6 named checkpoints; you can edit their positions and rules before or after accepting the plan. The existing collection-game generator is still available.
- **Three new tools for text agents**: `scene_query` finds nearby or named objects, `apply_batch` validates a group of edits and applies it in one undo step, and `playtest` checks gameplay on a copy of the scene. The built-in assistant can retry one invalid plan only if you opt in. [Agent guide](https://github.com/rem1xzov/Tersivo/blob/v0.0.5/HARNESS.md).
- The editor reuses unaffected scene nodes and no longer fetches and redraws an unchanged scene every animation frame. A moving scene still requires render work.

Windows installer and Linux downloads are unsigned. Compare a downloaded file to `SHA256SUMS` from this release. Existing .tersivo projects remain supported; save a copy before opening newer projects in older editors. No server, account, or model is required to try the sample. External MCP clients still need Node 24.
