# Tersivo 0.0.18 — Linked prefabs and tree copies

- **Project levels** now offers Save linked, Place linked and Publish from selection. Publish from a linked root to propagate fields across levels while retaining root placement and local overrides. Existing independent placements stay independent. Save a new prefab for a different hierarchy.
- **Arrange siblings** can copy multiple trees with a signed local offset. It preserves components, remaps parents and direct numeric game API targets inside the selection, and keeps external IDs unchanged. Computed references are outside this remapping.
- **Project agent and MCP** use the same reviewable transactions. Undo and Redo cover the latest project transaction for ten minutes until the next edit. Offline exports use resolved level data.
- **Scene sync** supports optional incremental MCP pages. The editor can reuse unchanged rows. Agent repairs can send a staged change summary with relevant current rows. Missing baselines fall back to bounded context.

[Protocol and limits](https://github.com/rem1xzov/Tersivo/blob/v0.0.18/HARNESS.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.18/docs/start-ru.md) · [Previous release](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.17)

Windows x64 and Linux x86-64 are desktop builds. The Android debug APK is the RailRunner sample game. Check downloads against SHA256SUMS.
