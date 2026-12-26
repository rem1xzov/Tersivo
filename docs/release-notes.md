# Tersivo 0.0.16 — Build a row and reuse it

1. Open **Hierarchy → Arrange siblings**. Pick objects in the order you want them, starting with the anchor.
2. Choose a local axis and a signed distance. **Set spacing** starts at the anchor and places the rest at equal intervals. **Shift** moves the whole selection by the same amount.
3. Name the selection and click **Group picks**. Close the panel, select the new group and save it as a prefab for reuse.

Grouping keeps object IDs, components and child trees. The new pivot is the first picked origin. Coordinates are relative to the new parent, so scripts reading local positions will see new values. Physics bodies and other root-only components cannot be grouped. Grouping accepts 2–24 siblings, spacing and shifting accept 2–25. Each operation is one Undo.

The same operations work in MCP batches, isolated previews and first-stage autonomous proposals. Existing projects use their original scene format. No online service is required for manual edits.

[Русский старт](start-ru.md) · [MCP guide](../HARNESS.md) · [Previous release](release-0.0.15.md)

Desktop installers are unsigned. The Android APK is a sample game. Keep a backup before upgrading.
