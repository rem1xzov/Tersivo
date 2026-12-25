import {terrainBounds,terrainEvidence,terrainHeight} from "./world-terrain";
import { keyForAsset } from "./semantic-catalog";
import { Box3, Euler, Matrix4, Quaternion, Vector3 } from "three";
import { z } from "zod";
import { queryShape } from "./harness-schema";

const rad = Math.PI / 180,
  eps = 1e-8;
const round = (n: number) => {
  if (!Number.isFinite(n))
    throw Error("World transform is outside numeric range");
  return Number(n.toFixed(3));
};
const arr = (v: Vector3) => v.toArray().map(round);
const vec = (v: number[]) => new Vector3(v[0], v[1], v[2]);
const bytes = (v: any) => new TextEncoder().encode(JSON.stringify(v)).length;
export const SPATIAL_BYTES = 12288;
export const FRAME =
  "World axes: +X right, +Y above, -Z forward. Directions and near use origins; inside compares complete world-axis bounds, not mesh collision. Units: scene units; local Euler degrees YXZ.";
export type Identity = {
  projectId?: string;
  sceneId?: string;
  selectedId?: number | null;
};

/** A short-lived index over editor registry snapshots. Never opens assets or sends them to a model. */
function index(rows: any[]) {
  const byId = new Map<number, any>(rows.map((o) => [o.id, o])),
    matrices = new Map<number, Matrix4>(),
    boxes = new Map<number, Box3 | null>();
  function obj(id: number) {
    const o = byId.get(id);
    if (!o) throw Error("Unknown entity " + id);
    return o;
  }
  function matrix(id: number): Matrix4 {
    if (matrices.has(id)) return matrices.get(id)!;
    const o = obj(id),
      m = new Matrix4().compose(
        vec(o.p),
        new Quaternion().setFromEuler(
          new Euler(o.r[0] * rad, o.r[1] * rad, o.r[2] * rad, "YXZ"),
        ),
        vec(o.s),
      );
    if (o.parent) m.premultiply(matrix(o.parent));
    if (m.elements.some((v) => !Number.isFinite(v)))
      throw Error("World transform is outside numeric range");
    matrices.set(id, m);
    return m;
  }
  const position = (id: number) =>
    new Vector3().setFromMatrixPosition(matrix(id));
  function bounds(o): Box3 | null {
    if (boxes.has(o.id)) return boxes.get(o.id)!;
    let b = null,
      m = matrix(o.id);
    if (o.tilemap2d) {
      const { cells, size } = o.tilemap2d;
      b = new Box3();
      for (let i = 0; i < cells.length; i++) {
        const y = cells.length - i - 1,
          l = cells[i].indexOf("#"),
          r = cells[i].lastIndexOf("#");
        if (l < 0) continue;
        b.expandByPoint(new Vector3(l * size, y * size, 0));
        b.expandByPoint(new Vector3((r + 1) * size, (y + 1) * size, 0));
      }
      b = b.isEmpty() ? null : b.applyMatrix4(m);
    } else if(o.terrain){
      const a=terrainBounds(o.terrain); b=new Box3(vec(a.min),vec(a.max)).applyMatrix4(m);
    } else if (o.sprite2d)
      b = new Box3(
        new Vector3(-0.5, -0.5, 0.03),
        new Vector3(0.5, 0.5, 0.03),
      ).applyMatrix4(m);
    else if (o.kind === "Sphere") {
      // Radius .5 ellipsoid: each affine matrix row's length gives this axis's extent, even under shear.
      const a = m.elements,
        c = position(o.id),
        h = new Vector3(
          ...[0, 1, 2].map((i) => 0.5 * Math.hypot(a[i], a[i + 4], a[i + 8])),
        );
      b = new Box3(c.clone().sub(h), c.clone().add(h));
    } else if (["Floor", "Cube"].includes(o.kind))
      b = new Box3(
        new Vector3(-0.5, -0.5, -0.5),
        new Vector3(0.5, 0.5, 0.5),
      ).applyMatrix4(m);
    // Groups/lights/cameras have no rendered volume; arbitrary meshes are not unit cubes.
    boxes.set(o.id, b);
    return b;
  }
  function lineage(o) {
    let parent = o.parent;
    const links = [];
    while (parent) {
      const row = obj(parent);
      links.push({ id: row.id, name: row.name });
      parent = row.parent;
    }
    return {
      ancestors: links.slice(0, 4).reverse(),
      omittedAncestors: Math.max(0, links.length - 4),
    };
  }
  function hasAncestor(o, id) {
    let p = o.parent;
    while (p) {
      if (p === id) return true;
      p = obj(p).parent;
    }
    return false;
  }
  function spatial(o) {
    const m = matrix(o.id),
      b = bounds(o),
      a = m.elements;
    return {
      ...(o.kind==="Model" && keyForAsset(o.asset) ? {catalogKey:keyForAsset(o.asset)!.key,nominalLocalSize:keyForAsset(o.asset)!.size}:{}),
      local: { p: o.p.map(round), r: o.r.map(round), s: o.s.map(round) },
      // Unit basis vectors encode mirrored or sheared hierarchies without misleading Euler angles.
      worldAxes: [0, 1, 2].map((i) => {
        const axis = new Vector3(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]);
        return axis.lengthSq() > eps ** 2 ? arr(axis.normalize()) : null;
      }),
      bounds: b ? { min: arr(b.min), max: arr(b.max) } : null,
      ...(!b
        ? {
            boundsReason:
              o.kind === "Model"
                ? "unknown-mesh"
                : o.tilemap2d
                  ? "empty-tilemap"
                  : "non-mesh",
          }
        : {}),
      ...lineage(o),
    };
  }
  return { obj, position, bounds, spatial, hasAncestor };
}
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
  const ix = index(rows),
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
  const result = {
    revision,
    ...identity,
    ...(spatial ? { frame: FRAME } : {}),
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
      role: o.role ?? "None",
      parent: o.parent ?? null,
      ...(o.terrain?{terrain:terrainEvidence(o)}:{}),
      ...(o.rpg ? {rpg:o.rpg.type,...(o.rpg.key?{itemKey:o.rpg.key}:{})} : {}),
      ...(o.character3d?{view:o.character3d.view}:{}),
      ...(o.script?{hasScript:true}:{}),
      world: arr(world),
      ...(o.trigger ? { trigger: o.trigger.when } : {}),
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
    },
    neighbors: near.objects,
    omittedNeighbors: near.total - near.objects.length,
    children: children
      .slice(0, 8)
      .map((o) => ({ id: o.id, name: o.name, kind: o.kind })),
    omittedChildren: Math.max(0, children.length - 8),
  };
}
