# Seeded 3D worlds

`Hierarchy → World generator` (or **Assets → World generator**) adds a bounded 16–48-unit 3D landscape to the current level. It works offline and does not ask a provider for raw vertex data. On the untouched default scene the optional starter-floor/cube replacement also frames the existing unmodified camera. Custom scenes are never silently cleared; choose a free footprint. A world is exterior scenery with collision, not a game until you add gameplay, characters, and goals.

- Seed, side length, biome (temperate, boreal, arid), relief, lake, roads, tree count (0–18), buildings (0–3), and origin are authorable. The same parameters recreate the same geometry/layout on another machine. The 1-unit heightfield uses the same triangle diagonal for physical contacts, rendering, and height queries.
- The road is a continuous flat strip on local X at Z=0 (2.4 units wide), with access paths to up to three leveled building sites south of it. Forest species, heights, and spacing depend on the seed and biome. All trees and buildings are separate editable local catalog glTF instances, with actual trunk/footprint collision bodies. Cottages/lodges are exterior-only meshes, not enterable interiors.
- Lake water is a depth-tested **visual** surface over a real recessed terrain basin. There is physical ground beneath it; swimming, buoyancy, fluid simulation, bridges, mesh collision and erosion are not implemented. Terrain edges are finite and may be fallen off. NPC navigation is horizontal; author NPC routes on the flat road or settlement pad.
- The Terrain inspector changes the selected Floor's generator fields. This changes the surface, color palette and overlays, **not** separately placed trees/buildings or player positions. Reposition models when changing terrain heights/size. Use Undo to revert a regeneration. Removing a terrain Floor does not remove its independent model rows. Rotation and scale are intentionally locked to preserve matching rendering and physics. The revisioned world plan is atomic, undoable and shareable; the saved `.tersivo` stores a compact recipe and ordinary model rows rather than a large mesh payload. One terrain per 3D level.
- Counts are exact: a crowded configuration that cannot leave nonoverlapping vegetation and access lanes returns an error. Increase world size or reduce the counts. Max expanded scene edits remains 25 per agent/MCP batch, including generated model objects and other edits. World previews/imports use disposable native scenes and cannot change live geometry/assets.

## Agent/MCP example

Read `scene_query` for revision and existing IDs. Remove any overlapping old floor explicitly and generate into a free area:

```json
{
  "op": "world",
  "seed": 42,
  "size": 28,
  "biome": "boreal",
  "relief": 2,
  "water": true,
  "roads": true,
  "trees": 14,
  "buildings": 3,
  "p": [0, 0, 0]
}
```

Include this action in the usual `apply_batch({revision,actions:[...]})` or native scene agent plan. For empty space, it generates 18 objects. The world action expands to one terrain Floor, then separate collidable model rows. Normal create/set/delete/place actions can follow (within 25 expanded total). A single terrain config on a new Floor may be created directly with `terrain:{seed,size,biome,relief,water,roads,buildings}`; this generates **ground and overlays only**, not trees/buildings. This is useful when authoring specific custom village models yourself.

Use `scene_query({detail:"spatial",heights:[[0,0],[6,-8]]})` to get actual terrain surface heights in world coordinates, rounded to millimeters (null outside terrain). Add a character's own collider foot offset to Y. Scene context includes the terrain recipe, road extent, and water elevation, not height samples for every vertex or images.

### Verification

`node tests/world-generator-test.cjs` exercises the real ECS/WASM scene, deterministic generation, provider JSON fixture, preview isolation, stale revisions, failure rollback, native undo/save/reopen, real Cannon heightfield slope and basin contacts, and semantic height probes. `node tests/world-browser-test.cjs` drives the actual editor renderer+native scene via isolated test transport, then exports a playable world offline and wins a road challenge in the real Chromium WebGL player. Paid providers and a physical mobile device are not required in these checks.
