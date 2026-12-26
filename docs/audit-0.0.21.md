# Tersivo 0.0.21 audit

Baseline f519c452b47fc508e103b65736eb9d042f99a5f8. Review covered project loading, scene validation, level and prefab storage, rendering and resource lifetime, playback, export, project planner inputs, MCP pagination and release tests. This was a targeted audit, not a proof of all code paths.

## Reproductions and changes

1. On a modified TwinBeacons document with a missing texture, Project reported only “Missing texture”. Calling exportGame directly accepted that same document because filtering existing assets silently omitted unknown UUIDs. Normally the editor already rejected it on open. A missing soundtrack was grouped with bad level links. The export collector also included arbitrary asset fields on non-model rows. src/dependencies.ts now supplies the checks in scene.ts, project.ts and export.ts. tests/dependencies.cjs exercises absent texture, wrong prefab type, absent music, irrelevant asset fields and actual web output.
2. The original viewport-cache.mjs reused the same visual node across two independent loads with identical row and asset IDs. visuals.ts also keyed resources solely by UUID. The editor now increments a document generation on successful New/Open, clears its resource pool, resets selection context and invalidates visual keys. tests/viewport-cache.test.mjs verifies replacement across generations and reuse within one. This is a node identity regression test, not a pixel comparison of two different GLBs.
3. project_graph rejected revision as an unknown field, so callers could not fence paginated reads. campaign-harness.ts checks a supplied revision before serialization. tests/scene-contract.test.cjs sends actual stdio MCP requests including a stale page. tests/procedural-mesh-browser.cjs uses the built editor with a local IPC adapter and checks Russian report display and invalidation. No new network service or model call is required.

## Boundaries

The report enumerates declared references and distinct package resources across all levels, including unreachable ones. A prefab-only asset counts as a reference but is not packaged until used by a level. Texture fields are counted conservatively even for visual kinds that may ignore them. The report neither deletes assets nor inspects arbitrary script-computed references, external files or decoded GPU data. It checks declared resource types, not every possible media decoding failure. Invalid projects still fail fast on the first broken reference. No file format bump or migration is needed.

The release workflow retains the installed desktop checks, Android touch cancellation synchronization and chat redaction assertions. No timeout or assertions were relaxed.
