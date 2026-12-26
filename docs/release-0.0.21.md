# Tersivo 0.0.21 — Resource checks and project isolation

- Open **Project levels → Asset usage** to inspect level and prefab references. The report clears after edits.
- Library validation and export now identify the affected level or prefab, object number when present, field, UUID and expected resource type. Export checks every level before starting trial playback.
- Opening a different copy of a project refreshes GPU nodes and cached resources even when UUIDs match. Level changes within one open document can still reuse assets.
- MCP project_graph supports paged dependency queries and an optional revision guard. The project planner gets a bounded sample without media payloads.

[Audit and limits](https://github.com/rem1xzov/Tersivo/blob/v0.0.21/docs/audit-0.0.21.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.21/docs/start-ru.md)

Use SHA256SUMS to check desktop downloads. The Android debug APK is a sample game.
