# Spatial queries and focused editing

Select a window in the viewport or hierarchy, choose the selected-object scope, and type, for example, “Hang two red curtains on this window.” The configured model gets the selected ID, scene/project identity, local transform, world bounds/axes, a small nearest-neighbor and direct-child list, and your request. No screenshot, imported model/texture bytes, private paths or script source are sent. Neighbors are **read-only context**. The result is a proposal: review its exact actions before applying. A model failing to return a valid proposal changes nothing.

A focused model can edit the target’s appearance/name/transforms or create up to twelve simple Cube/Sphere/Group children under it. A child’s position/scale is **parent-local**. Moving a parent moves its existing descendants normally. No free scripts, deletion, reparenting, arbitrary project actions or changes to neighbors in this mode. Selection, scene or revision changes invalidate the plan; this also applies if you select something else and select the original again. Applying needs the matching review ID. One Undo reverses the batch. The broader scene and campaign workflows are separate explicit scopes. API usage is billed by the chosen provider, not by Tersivo.

## MCP: `scene_query`

```json
{"name":"Window","detail":"spatial","limit":2}
```

Get the target ID from the result, then ask for nearby objects to its left:

```json
{"near":12,"relation":"left","radius":4,"detail":"spatial","limit":6}
```

- IDs are local to the scene. The result includes `projectId`, `sceneId`, `revision`, `selectedId`, `total`, `nextOffset`. Use the first three as guards on further pages. Paused Edit mode is required for a stable snapshot; moving geometry in Play changes each frame.
- `near` sorts by distance between object origins, ties by ID (scene units). Positive world X means right, positive Y means above and negative Z means forward, **not** screen-relative to the current viewport. `relation:"near"` uses five units by default; `radius` overrides and restricts any relation. `inside` means the candidate's **world AABB is wholly contained** in the reference AABB; it does not mean “inside the exact mesh.” Unknown bounds cannot prove containment. `under` filters descendants by ancestor ID.
- `detail:"spatial"` adds `local.{p,r,s}`, normalized world X/Y/Z basis vectors (`null` for collapsed axes), AABB `bounds.{min,max}`, and up to four nearest named ancestors with an omitted count. Rotations use Euler degrees in YXZ order. Nonuniform scales and rotated/mirrored parent chains are composed in draw order, including shear. Sphere bounds use transformed spherical extents; tiles use occupied cell extents and sprites their plane. No fabricated unit-cube bounds for arbitrary imported GLTF models, groups, lights or cameras: `bounds:null` plus reason. AABB here describes an object, not the union of its children.
- `limit` is at most 32; a UTF-8 output ceiling of 12 KiB may shorten a page. Resume from `nextOffset`, not `offset+limit`. Full geometry, image understanding, and occlusion are **not** implied. Use the existing full state tool only when truly needed.

## Reference size measurement

The deterministic fixture creates 400 parented objects, Russian names and 1,100-character dummy scripts. For an edit to one object, JSON payload alone (no system prompt or generated output):

| Description | UTF-8 bytes | `cl100k_base` tokens |
|---|---:|---:|
| Complete object records | 510,030 | 145,203 |
| General bounded edit context | 3,908 | 1,295 |
| Focused geometry + neighbors | 2,255 | 712 |

This is a fixed synthetic example, not a measured reduction in model billing across projects. The general mode already omits source; the honest like-for-like comparison here is **1,295 to 712**. Different scenes, providers, prompts and tokenizers yield different results. Tests require no credentials or model downloads. To reproduce, run `TERSIVO_TOKEN_FIXTURE=/tmp/tersivo-count TERSIVO_CORE=/path/to/engine node tests/semantic-scene-test.cjs`. The optional folder contains three synthetic JSONs for counting with `tiktoken==0.12.0` and `get_encoding('cl100k_base').encode(text)`. It never contains user project data.
