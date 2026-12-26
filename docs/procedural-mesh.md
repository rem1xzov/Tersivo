# Procedural models

In Project → Assets choose **Procedural mesh**, or create a Model using a project/scene agent. Its inspector shows the recipe JSON and triangle bound; Apply replaces the recipe as a single undoable edit. Recipes work offline, are saved in projects/prefabs and are interpreted identically in editor Play and exported games. Use an imported Model **or** a recipe, not both.

Example agent action, a fluted base carrying an extruded arrow:

```json
{"op":"create","kind":"Model","name":"Trail marker","p":[0,0,0],"mesh":{"parts":[
  {"shape":"lathe","profile":[[0.45,0],[0.55,0.12],[0.18,0.3],[0.16,1.2]],"segments":8,"color":"#926347"},
  {"shape":"extrude","outline":[[-0.55,-0.15],[0.25,-0.15],[0.25,-0.35],[0.7,0],[0.25,0.35],[0.25,0.15],[-0.55,0.15]],"depth":0.12,"p":[0,1.2,0],"color":"#e7b555"}
]}}
```

- **box / sphere**: unit side / diameter centered at local origin.
- **lathe**: 2–16 `[radius,y]` points strictly ascending in Y with nonzero internal radii; revolve around Y, 3–32 segments (default 12). Flat caps close positive-radius ends.
- **extrude**: 3–16 ordered `[x,y]` corners of a simple polygon, including concave shapes. Non-collinear, no duplicate closing vertex, intersections or holes. Extrudes along Z, centered at ±depth/2.
- Each part supports local position `p`, rotation `r` (degrees YXZ), positive scale `s`, color, roughness and metalness. Entity material overrides take precedence; transforms compose with the entity/parent. No asset paths, expressions, external services or raw GPU programs.
- Max 16 parts and 4,096 triangle slots per recipe, 512 parts and 65,536 triangle slots per scene. One recipe counts as one scene edit. Remove a procedural Model like any other entity.
- Visible geometry is **not** automatically a collider. A root physical/Player model requires a separate explicit `collider3d`. The Inspector offers an editable enclosing box (where representable), not precise triangle or concave collision. For openings author separate simpler collision parts. Spatial bounds are conservative world AABBs, not proof of overlap or traversability.
- This is parametric composition, not arbitrary 3D generative AI, sculpting or boolean CSG. It does not recognize whether a design resembles a requested subject.
