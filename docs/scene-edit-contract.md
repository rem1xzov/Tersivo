# Scene edit contract

To add a scene property, extend `props` and its runtime validator, not each
provider or protocol. `scene-contract.ts` projects these definitions into
persisted rows, individual MCP tools and tagged edit actions. A set changes the
given fields; it cannot change the object's kind or ID. All edit commands reject
unknown fields. The saved row decoder still ignores unknown fields when opening
existing projects.

| Path | Additional restrictions |
| --- | --- |
| Scene, MCP create/set/delete, revision-checked batch | Positive integer IDs up to 100,000,000; p/r/s must be three finite numbers, each within ±1,000,000. Negative and zero scale remain representable. |
| Manual single-turn scene planner | Transform components within ±100,000, as before. |
| Campaign editObject | Same scene syntax except script is forbidden, including a request to clear it. |
| Selected-object edits and autonomous plans | The same action syntax *plus* their existing target/permissions, allowed operations, script scope and review checks. |

Shape validation does not grant permission to apply an edit. The owning scene
validates references, assets, components and play state; a batch remains atomic.
Place/world macros must expand to valid edits. Compact query projections are
observations, not accepted replacements for whole scene rows.

`node tests/scene-contract.test.cjs` exercises the native scene, batch handler,
real MCP stdio bridge, a local model fixture, and campaign schema with identical
valid/invalid inputs. It also checks legacy row bounds and the narrower planner
and campaign limits. This runs as part of `npm run test:projects` with the normal
built SDK/WASM.
