import { mergedCells } from "./tilemap";
import { Box3, Vector3 } from "three";
import { keyForAsset } from "./semantic-catalog";
import { recipeSummary, recipeWorldBounds } from "./mesh-recipe";
import { terrainBounds } from "./world-terrain";
import { worldTransforms } from "./world-transform";
const eps = 1e-8;
export const round = (n: number) => {
  if (!Number.isFinite(n))
    throw Error("World transform is outside numeric range");
  return Number(n.toFixed(3));
};
export const arr = (v: Vector3) => v.toArray().map(round);
const vec = (v: number[]) => new Vector3(v[0], v[1], v[2]);
/** A short-lived index over editor registry snapshots. Never opens assets or sends them to a model. */
export function spatialIndex(rows: any[]) {
  const byId = new Map<number, any>(rows.map((o) => [o.id, o])),
    resolveMatrix = worldTransforms(byId),
    boxes = new Map<number, Box3 | null>();
  function obj(id: number) {
    const o = byId.get(id);
    if (!o) throw Error("Unknown entity " + id);
    return o;
  }
  function matrix(id: number) {
    obj(id);
    const m = resolveMatrix(id);
    if (!m) throw Error("World transform is outside numeric range");
    return m;
  }
  const position = (id: number) =>
    new Vector3().setFromMatrixPosition(matrix(id));
  function bounds(o): Box3 | null {
    if (boxes.has(o.id)) return boxes.get(o.id)!;
    let b = null,
      m = matrix(o.id);
    if (o.tilemap2d) {
      const { size } = o.tilemap2d, cells = mergedCells(o.tilemap2d, false);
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
    } else if (o.mesh) {
      b = recipeWorldBounds(o.mesh, m);
    } else if (o.terrain) {
      const a = terrainBounds(o.terrain);
      b = new Box3(vec(a.min), vec(a.max)).applyMatrix4(m);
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
    if (b && ![...b.min.toArray(), ...b.max.toArray()].every(Number.isFinite))
      b = null;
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
    let p = o.parent,
      depth = 0;
    while (p) {
      if (++depth > 64) throw Error("Invalid parent or cycle");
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
      ...(o.mesh ? { mesh: recipeSummary(o.mesh) } : {}),
      ...(o.kind === "Model" && keyForAsset(o.asset)
        ? {
            catalogKey: keyForAsset(o.asset)!.key,
            nominalLocalSize: keyForAsset(o.asset)!.size,
          }
        : {}),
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
