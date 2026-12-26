import { readTileWindow, tileSummary } from "./tilemap";
import {timelineSummary,readTimeline} from "./timeline";
import {terrainEvidence,terrainHeight} from "./world-terrain";
import { spatialIndex, round, arr } from "./spatial-index";
import { sceneDiagnostics } from "./spatial-diagnostics";
import { describeComponents } from "./selection-policy";
import { z } from "zod";
import { queryShape } from "./harness-schema";

const eps = 1e-8;
const bytes = (v: any) => new TextEncoder().encode(JSON.stringify(v)).length;
export const SPATIAL_BYTES = 12288;
export const FRAME =
  "World axes: +X right, +Y above, -Z forward. Directions and near use origins; inside compares complete world-axis bounds, not mesh collision. Units: scene units; local Euler degrees YXZ.";
export type Identity = {
  projectId?: string;
  sceneId?: string;
  selectedId?: number | null;
};

export function semanticPage(
  rows: any[],
  revision: number,
  request: any = {},
  identity: Identity = {},
) {
  const q = z.object(queryShape).strict().parse(request);
  if (
    (q.revision !== undefined && q.revision !== revision) ||
    (q.sceneId !== undefined && q.sceneId !== identity.sceneId) ||
    (q.projectId !== undefined && q.projectId !== identity.projectId)
  )
    throw Error("Scene changed. Read scene_query again.");
  if (q.radius !== undefined && q.near === undefined)
    throw Error("radius requires near");
  if (q.relation !== undefined && q.near === undefined)
    throw Error("relation requires near");
  const ix = spatialIndex(rows),
    origin = q.near === undefined ? null : ix.position(q.near),
    radius = q.radius ?? 5;
  if (q.under !== undefined) ix.obj(q.under);
  const refBounds =
    origin && q.relation === "inside" ? ix.bounds(ix.obj(q.near)) : null;
  if (q.relation === "inside" && !refBounds)
    throw Error("Reference object has no known bounds.");
  function rel(o, w, d, ref) {
    const r = [];
    if (w.x < origin.x - eps) r.push("left");
    if (w.x > origin.x + eps) r.push("right");
    if (w.y > origin.y + eps) r.push("above");
    if (w.y < origin.y - eps) r.push("below");
    if (w.z < origin.z - eps) r.push("forward");
    if (w.z > origin.z + eps) r.push("behind");
    if (d <= radius) r.push("near");
    if (ref && ix.bounds(o) && ref.containsBox(ix.bounds(o))) r.push("inside");
    return r;
  }
  const items = rows
    .filter(
      (o) =>
        o.id !== q.near &&
        (!q.ids || q.ids.includes(o.id)) &&
        (!q.name || o.name?.toLowerCase().includes(q.name.toLowerCase())) &&
        (!q.tag||o.tags?.includes(q.tag)) &&
        (!q.role || q.role === o.role) &&
        (!q.kind || q.kind === o.kind) &&
        (!q.under || ix.hasAncestor(o, q.under)),
    )
    .map((o) => {
      const world = ix.position(o.id),
        distance = origin ? origin.distanceTo(world) : 0;
      return { o, world, distance };
    })
    .filter(
      (x) =>
        (q.radius === undefined || x.distance <= q.radius) &&
        (!q.relation ||
          rel(x.o, x.world, x.distance, refBounds).includes(q.relation)),
    )
    .sort((a, b) => a.distance - b.distance || a.o.id - b.o.id);
  const spatial = q.detail === "spatial",
    start = q.offset ?? 0;
  const tileObject=q.tiles ? ix.obj(q.tiles.id) : null;
  if(q.tiles && !tileObject?.tilemap2d) throw Error("Object has no tilemap.");
  const result = {
    ...(q.tiles?{tiles:readTileWindow(tileObject.tilemap2d,q.tiles,tileObject.color)}:{}),
    revision,
    ...identity,
    ...(q.timeline ? {timeline:readTimeline(ix.obj(q.timeline.id).timeline,q.timeline)} : {}),
    ...(spatial ? { frame: FRAME } : {}),
    ...(q.diagnostics ? { diagnostics: sceneDiagnostics(rows, q.diagnostics, ix) } : {}),
    total: items.length,
    nextOffset: null as null | number,
    ...(q.heights?{heights:q.heights.map(([x,z])=>{const t=rows.find(o=>o.terrain);const y=t?terrainHeight(t.terrain,x-t.p[0],z-t.p[2]):null;return {x,z,terrainId:y==null?null:t.id,y:y==null?null:round(y+t.p[1])};})}:{}),
    objects: [] as any[],
  };
  const visibleRef = origin && spatial ? ix.bounds(ix.obj(q.near)) : null;
  let used = bytes(result) + 64;
  for (const { o, world, distance } of items.slice(
    start,
    start + (q.limit ?? 12),
  )) {
    const row = {
      id: o.id,
      name: o.name,
      kind: o.kind,
      ...(o.tags?.length?{tags:o.tags}:{}),
      role: o.role ?? "None",
      parent: o.parent ?? null,
      ...(o.terrain?{terrain:terrainEvidence(o)}:{}),
      ...(o.tilemap2d ? {tilemap2d:tileSummary(o.tilemap2d)} : {}),
      ...(o.rpg ? {rpg:o.rpg.type,...(o.rpg.key?{itemKey:o.rpg.key}:{})} : {}),
      ...(o.character3d?{view:o.character3d.view}:{}),
      ...(o.script?{hasScript:true}:{}),
      world: arr(world),
      ...(o.trigger ? { trigger: o.trigger.when } : {}),
      ...(o.timeline ? {timeline:timelineSummary(o.timeline)} : {}),
      ...(o.spin ? { spin: o.spin } : {}),
      ...(o.character3d?{controller:o.character3d.view}:{}),
      ...(o.collider3d?{colliderParts:o.collider3d.parts.length}:{}),
      ...(o.door ? { doorFlag: o.door.flag } : {}),
      ...(spatial ? ix.spatial(o) : {}),
      ...(origin
        ? {
            distance: round(distance),
            ...(spatial
              ? { relative: rel(o, world, distance, visibleRef) }
              : {}),
          }
        : {}),
    };
    const cost = bytes(row) + 1;
    if (used + cost > SPATIAL_BYTES) break;
    result.objects.push(row);
    used += cost;
  }
  const end = start + result.objects.length;
  if (end < items.length) result.nextOffset = end;
  return result;
}

/** Focused provider context: geometry + nearby references, never images, source, paths or arbitrary entity dumps. */
export function focusContext(rows, revision, identity: Identity, id: number) {
  const focus = semanticPage(
    rows,
    revision,
    { ids: [id], limit: 1, detail: "spatial" },
    identity,
  ).objects[0];
  if (!focus) throw Error("Selected object no longer exists.");
  const near = semanticPage(rows, revision, { near: id, limit: 6 }, identity),
    children = rows.filter((o) => o.parent === id);
  const row = rows.find((o) => o.id === id);
  return {
    scope: "selected-object",
    frame: FRAME,
    revision,
    ...identity,
    focus: {
      ...focus,
      ...(row.color ? { color: row.color } : {}),
      body: row.body ?? "Off",
      hasScript: !!row.script,
      components: describeComponents(row),
    },
    neighbors: near.objects,
    omittedNeighbors: near.total - near.objects.length,
    children: children
      .slice(0, 8)
      .map((o) => ({ id: o.id, name: o.name, kind: o.kind,
        components: describeComponents(o) })),
    omittedChildren: Math.max(0, children.length - 8),
  };
}
