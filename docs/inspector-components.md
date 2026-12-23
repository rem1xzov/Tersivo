# Object inspector

The inspector shows the selected object's identity, transform, appearance and behavior tools. Optional gameplay components appear only when they are actually present on the selected object. Add Component shows compatible options and writes a real, undoable edit to that object. Creating a component opens its settings; there is no separate per-device “show this section” flag. Existing projects do not need a format migration.

- Game role starts as Pickup. Set the role back to None to remove it. Physics starts as Static; choose Off to remove it when no component requires static physics.
- Gameplay trigger sets an object-specific flag on entry by default. Change the flag, add a counter or a clock, or choose another outcome in its form. Door starts with the `have_key` flag. Adding it to an ordinary nonphysical root mesh also enables static physics; removing the door does not silently remove that physics.
- Event effects start with sparks and a chime on a pickup or on level win. Use Apply effects to change them or Remove effects to clear them. Models that include animation clips retain their animation controls.
- Add Side camera to a root Camera to switch the scene to 2D (one per scene). In a 2D scene, Sprite atlas turns a cube into a plane; Tile grid sets an ordinary root cube to a static unit grid, Z = 0 and zero rotation. Removing a side camera doesn't discard sprite or tile data. Already configured components remain editable even in pre-existing mixed scenes.
- Play mode is read-only. Changing the object, level, or scene revision dismisses an open picker; it cannot attach a component to the wrong object. Use Undo for the complete edit, including accompanying transform/physics changes.
