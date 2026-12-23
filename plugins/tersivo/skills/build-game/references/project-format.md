# File-first games, Tersivo 0.0.8

Small, playable, text-editable projects. Work only in a workspace the person has chosen. No remote server, package installation, editor process or API key is needed to author these JSON files. Saving a document does not render, export, or verify its game. For runtime testing use Tersivo on the same machine and open the new project.

Start with [rail-runner.tersivo](rail-runner.tersivo) (2D, tiled floor, player, collect all three tokens to win) or [keygate.tersivo](keygate.tersivo) (3D, key and exit). Standalone UTF-8 JSON, no comments, paths or additional files. Do not copy the plugin directory itself into the game.

Both starters use this small, supported single-level format: `{"version":2,"assets":{},"objects":[...]}`. The actual editor opens this as one editable level and saves the full v3 document when requested. Preserve embedded PNG data in the 2D starter: asset IDs are local references, not network URLs. No downloading assets or executing third-party code.

* `id`: unique positive numeric entity ID. Keep existing IDs and references; a new entity needs a fresh ID. `name` is the player-visible or author-facing string.
* `kind`: keep the starter's supported types, e.g. Cube, Sphere, Floor, Camera, Light. `p`, `r`, `s` are numeric triples (position, Euler angles in degrees, scale). `color` uses #RRGGBB. Retain the Player role and a useful camera; do not make a playable game solely from labels.
* For 2D use a Camera with `camera2d.height`, Cube sprites and an optional `texture` ID. For equal-size sprite frames use `sprite2d:{columns,rows,frames,fps}` as in the starter. `tilemap2d:{size,cells}`: rectangular array of equal-length strings (at most 32 × 32), rows top-first, # solid and . empty. Use a root Cube with unit scale, zero rotation. Keep the floor under the player and the exit reachable.
* The 3D key starts with `trigger:{"when":"enter","radius":0.95,"set":"have_key","message":"..."}`. The exit uses `require:"have_key"` and `finish:"win"`. Move the key, level geometry and exit to change the route; change both sides if you rename the flag. Keep the start position clear of the finish zone.
* If using multi-level v3 instead, use the live project tools to generate a valid project first. V3 uses a UUID project ID, title, menu boolean, start/current **level IDs**, levels containing {id,name,objects,next,music}, prefabs, and project-wide assets. Links must resolve; use null for no next level or music. Do not invent file paths or scene APIs.
* Only claim what you verified: JSON parsed; the file was created; or a specific live playtest won. If no editor was run, say so. Opening this document later is not the same as exporting an EXE.
