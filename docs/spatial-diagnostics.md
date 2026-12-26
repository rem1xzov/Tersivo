# Spatial evidence without screenshots

The existing `scene_query` tool accepts an optional `diagnostics` request:
```json
{"revision":7,"ids":[12],"limit":1,"diagnostics":{"subjects":[12],"corridor":{"from":[0,0,0],"to":[0,0,4],"radius":0.35,"height":1.8}}}
```
Read the current revision and IDs first. Use either option or both. Normal
queries stay small; neither scripts, binary mesh content nor screenshots are
needed. The diagnostic is read-only and uses the same scene revision as the
returned object page. It does not repair or move an object automatically.

- **Subjects** (1–8 IDs): `boundsOverlapIds` lists positive-volume intersections
  of *known world axis-aligned visual envelopes*. Rotated shapes, concave
  geometry and compound layouts can overlap in envelope without actually
  intersecting. Touching faces are not counted. Unmeasured imported meshes,
  non-meshes and terrain boxes are not treated as solid cubes.
- **Support**: a downwards ray through the subject envelope's center looks for
  actual static collider surfaces or the triangular terrain surface. The base
  uses the collider envelope when present, otherwise the visual envelope.
  A positive `gap` is distance above support; negative means the surface is
  above the envelope base. Contact tolerance is 0.02 scene units. At most 100
  units below the base are considered. No center hit does not exclude support
  at an edge, an intentional suspended object, or support by a dynamic body.
- **Corridor**: world feet endpoints, horizontal half-width `radius`, vertical
  height. Sweeps a square-footprint box along one straight segment through the
  initial static collider shapes. An axis-aligned solid box hit confirms
  `blocked`; an envelope-only hit (rotated/curved shape or heightfield) is
  `possible`. Compound shapes are checked per part, preserving empty doorways.
  `clear` rules out these static obstructions only; gaps in the floor, jumps,
  scripts, moving objects and reachable detours need an actual playtest.
  A side-camera level cannot be queried with a 3D corridor.
- **Limits**: 512 scene rows, 256 physics bodies, 512 rigid collider parts.
  The terrain is sampled separately. Exceeding a limit returns
  `coverage.complete:false` and `unknown`, never a partial all-clear.
  Detailed results list at most 8 IDs per hit class with omission counts.
  The ordinary semantic query still paginates at 12 KiB.

The query, render layout and gameplay share the same world transforms or
runtime collider constructors where applicable. Visual overlap uses visual
bounds; collision evidence uses physics shapes, never a catalogue nickname or
nominal asset size.
