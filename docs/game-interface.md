# In-game UI

In **Project levels → Edit game interface**, create text, health, inventory, objective and button widgets. Pick a corner or the center; widgets in one anchor stack in list order (Move up / Move down). Preview both HUD and menu, then **Save interface**. Closing without saving discards the draft. The preview shows illustrative values, not the current game. Use **Play** to see real values and test buttons. The same renderer runs offline in HTML5, Windows and Android game exports. Save the project to keep your layout.

**HUD** is displayed during play. A button with **Open menu** opens an authored in-game menu and pauses simulation. **Close menu** or Escape resumes; a fallback return button is always available when none was authored. The original campaign start/continue screen is separate. **Interact** sends one game tick of the same E input as the keyboard; it does not run code or fire arbitrary events. Health and inventory display live RPG data; when the current level has no RPG player, they are marked unavailable, not fabricated. Objective uses the current RPG quest, then the existing trigger objective; at the end it shows the result.

**For agents:** read `project_graph.ui`, modify the wanted widgets, then submit a revision-gated `project_propose` action. This **replaces the full layout**, so include unchanged widgets. User approval, discard, stale checks and whole-project rollback are the same as for other project plans. Unlike a scene-only change, editing the HUD cannot silently Auto-apply.

```json
{"op":"setGameUI","widgets":[
  {"id":"health","kind":"health","anchor":"top-left"},
  {"id":"quest","kind":"objective","anchor":"top-right"},
  {"id":"bag","kind":"button","label":"Satchel","anchor":"bottom-right","action":"openMenu"},
  {"id":"contents","kind":"inventory","screen":"menu","anchor":"center"},
  {"id":"back","kind":"button","screen":"menu","anchor":"center","action":"closeMenu"}
]}
```

All projects share the same bounded schema: up to 16 widgets, unique IDs, 80 characters per label, five anchors; no URLs, HTML, external fonts or executable actions. Projects without widgets keep their original HUD and menus. Authoring is structured (stacked anchors), not a free-positioned canvas UI system.
