// Snapshot evidence, not simulation: no action, approval, script or binary asset load.
// Use the renderer frame for layout and the same shape factory as the game for
// physical evidence. A guessed mesh envelope must never make a route impassable.
import * as C from "cannon-es";
import { Box3, Vector3 } from "three";
import {
  colliderBoxes,
  gameBodyMode,
  makeColliderBody,
  segmentEntry,
} from "./collider-geometry";
import { spatialIndex, round } from "./spatial-index";
import { terrainGrid, terrainHeight } from "./world-terrain";
import { diagnosticRequest, type DiagnosticRequest } from "./spatial-request";

const limits = { rows: 512, bodies: 256, shapes: 512, ids: 8 } as const;
const skin = 0.02,
  epsilon = 1e-7,
  probeDepth = 100;
type Part = { id: number; box: Box3; exactBox: boolean };
const bounds3 = (lo: C.Vec3, hi: C.Vec3) =>
  new Box3(new Vector3(lo.x, lo.y, lo.z), new Vector3(hi.x, hi.y, hi.z));
const positiveOverlap = (a: Box3, b: Box3) =>
  ["x", "y", "z"].every(
    (k) =>
      Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > epsilon,
  );
function hitIds(ids: Iterable<number>) {
  const values = [...new Set(ids)].sort((a, b) => a - b);
  return {
    ids: values.slice(0, limits.ids),
    omitted: Math.max(0, values.length - limits.ids),
  };
}

export function sceneDiagnostics(
  rows: any[],
  request: DiagnosticRequest,
  ix = spatialIndex(rows),
) {
  const q = diagnosticRequest.parse(request);
  const targetIds = [...new Set(q.subjects ?? [])].sort((a, b) => a - b);
  for (const id of targetIds) ix.obj(id); // Unknown ID is not a successful empty check.
  const limitResult = (reason: string) => ({
    coverage: { complete: false, reason },
    subjects: targetIds.map((id) => ({ id, support: { status: "unknown" } })),
    ...(q.corridor ? { corridor: { status: "unknown" } } : {}),
  });
  if (rows.length > limits.rows) return limitResult("row-limit");

  const sorted = [...rows].sort((a, b) => a.id - b.id);
  const planar = rows.some((o) => o.kind === "Camera" && o.camera2d);
  if (q.corridor && planar) return limitResult("corridor-3d-only");
  const terrain = rows.find((o) => o.terrain);
  const grid = terrain ? terrainGrid(terrain.terrain) : null;
  const bodies = new Map<number, C.Body>();
  const staticParts: Part[] = [],
    physicalBoxes = new Map<number, Box3>();
  let shapeCount = 0,
    bodyCount = 0,
    unknownVisuals = 0;
  const visuals = new Map<number, Box3>();
  for (const o of sorted) {
    // Heightfields may contain empty space under scenery/water, so don't use
    // their rendering envelope as a solid object or as overlap evidence.
    if (!o.terrain && targetIds.length) {
      const v = ix.bounds(o);
      if (v) visuals.set(o.id, v);
      else if (o.kind === "Model") unknownVisuals++;
    }
    const mode = gameBodyMode(o);
    if (mode === "Off") continue;
    if (++bodyCount > limits.bodies) return limitResult("body-limit");
    if (o.terrain) continue; // Consult the real triangular surface directly.
    const body = makeColliderBody(o, planar);
    if (!body) continue;
    shapeCount += body.shapes.length;
    if (shapeCount > limits.shapes) return limitResult("shape-limit");
    const envelope = new Box3();
    for (const { lo, hi, exactBox } of colliderBoxes(body)) {
      const box = bounds3(lo, hi);
      envelope.union(box);
      if (mode === "Static") staticParts.push({ id: o.id, box, exactBox });
    }
    physicalBoxes.set(o.id, envelope);
    if (mode === "Static") bodies.set(o.id, body);
  }
  function subject(id: number) {
    const row = ix.obj(id),
      visual = visuals.get(id),
      physical = physicalBoxes.get(id);
    const overlap = hitIds(
      visual
        ? [...visuals]
            .filter(([other, b]) => other !== id && positiveOverlap(visual, b))
            .map(([other]) => other)
        : [],
    );
    const common = {
      id,
      boundsOverlapIds: overlap.ids,
      ...(overlap.omitted ? { omittedOverlaps: overlap.omitted } : {}),
      ...(visual ? {} : { visualBounds: "unknown" }),
    };
    const b = physical ?? visual;
    if (!b || row.terrain) return { ...common, support: { status: "unknown" } };
    const center = b.getCenter(new Vector3()),
      x = center.x,
      z = center.z,
      base = b.min.y;
    const top = b.max.y + skin,
      bottom = base - probeDepth,
      from = new C.Vec3(x, top, z),
      to = new C.Vec3(x, bottom, z);
    let best: { id: number; gap: number } | null = null;
    const consider = (other: number, y: number) => {
      if (y > top || y < bottom) return;
      const gap = base - y;
      if (
        !best ||
        Math.abs(gap) < Math.abs(best.gap) ||
        (Math.abs(gap) === Math.abs(best.gap) && other < best.id)
      )
        best = { id: other, gap };
    };
    if (terrain && terrain.id !== id) {
      const h = terrainHeight(
        terrain.terrain,
        x - terrain.p[0],
        z - terrain.p[2],
        grid!,
      );
      if (h !== null) consider(terrain.id, terrain.p[1] + h);
    }
    const candidates = new Set(
      staticParts
        .filter(
          (p) =>
            p.id !== id &&
            x >= p.box.min.x &&
            x <= p.box.max.x &&
            z >= p.box.min.z &&
            z <= p.box.max.z &&
            top >= p.box.min.y &&
            bottom <= p.box.max.y,
        )
        .map((p) => p.id),
    );
    const ray = new C.Ray(from, to);
    ray.mode = C.Ray.ALL;
    ray.skipBackfaces = true;
    for (const other of candidates) {
      ray.callback = (hit: C.RaycastResult) => {
        if (hit.hitNormalWorld.y > epsilon)
          consider(other, hit.hitPointWorld.y);
      };
      ray.intersectBody(bodies.get(other)!, new C.RaycastResult());
    }
    return {
      ...common,
      basis: physical ? "collider-aabb" : "visual-aabb",
      support: best
        ? {
            status:
              Math.abs(best.gap) <= skin
                ? "contact"
                : best.gap > 0
                  ? "gap"
                  : "surface-above-base",
            surfaceId: best.id,
            gap: round(best.gap),
          }
        : { status: "no-surface" },
    };
  }
  function corridor(c: NonNullable<DiagnosticRequest["corridor"]>) {
    const hits: { id: number; t: number; exact: boolean }[] = [];
    const submit = (id: number, box: Box3, exact: boolean) => {
      // Open vertical interval ignores a floor being touched by the probe's feet.
      const lo = [
        box.min.x - c.radius,
        box.min.y - c.height + epsilon,
        box.min.z - c.radius,
      ];
      const hi = [
        box.max.x + c.radius,
        box.max.y - epsilon,
        box.max.z + c.radius,
      ];
      const t = segmentEntry(c.from, c.to, lo, hi);
      if (t !== null) hits.push({ id, t, exact });
    };
    for (const { id, box, exactBox } of staticParts) submit(id, box, exactBox);
    if (terrain) {
      // Each pair of terrain triangles is bounded by the four real height
      // samples of its own cell. A distant peak must not block a flat road.
      // No triangle in a cell exceeds its highest corner; a hit against
      // this upper envelope is still only possible (not proof of a hit).
      const n = terrain.terrain.size,
        h = n / 2,
        [x, y, z] = terrain.p,
        g = grid!;
      let first = Infinity;
      for (let i = 0; i < n; ++i)
        for (let j = 0; j < n; ++j) {
          const roof =
            y + Math.max(g[i][j], g[i + 1][j], g[i][j + 1], g[i + 1][j + 1]);
          if (Math.min(c.from[1], c.to[1]) >= roof - epsilon) continue;
          const t = segmentEntry(
            c.from,
            c.to,
            [x - h + i - c.radius, -Infinity, z + h - j - 1 - c.radius],
            [x - h + i + 1 + c.radius, roof - epsilon, z + h - j + c.radius],
          );
          if (t !== null) first = Math.min(first, t);
        }
      if (Number.isFinite(first))
        hits.push({ id: terrain.id, t: first, exact: false });
    }
    hits.sort((a, b) => a.t - b.t || a.id - b.id);
    const exactIds = new Set(hits.filter((h) => h.exact).map((h) => h.id));
    const blocked = hitIds(exactIds);
    const candidates = hitIds(
      hits.filter((h) => !exactIds.has(h.id)).map((h) => h.id),
    );
    return {
      status: blocked.ids.length
        ? "blocked"
        : candidates.ids.length
          ? "possible"
          : "clear",
      blockingIds: blocked.ids,
      possibleIds: candidates.ids,
      ...(blocked.omitted + candidates.omitted
        ? { omittedHits: blocked.omitted + candidates.omitted }
        : {}),
      ...(hits.length
        ? {
            first: {
              id: hits[0].id,
              fraction: round(hits[0].t),
              evidence: hits[0].exact ? "solid-box" : "envelope",
            },
          }
        : {}),
    };
  }
  return {
    ...(targetIds.length
      ? {
          supportProbe: "center-down-static",
          maxDrop: probeDepth,
          contactTolerance: skin,
        }
      : {}),
    ...(q.corridor ? { corridorScope: "straight-static-colliders" } : {}),
    coverage: {
      complete: true,
      rows: rows.length,
      physicalBodies: bodyCount,
      colliderParts: shapeCount,
      ...(targetIds.length ? { unknownVisuals } : {}),
      ...(planar ? { plane: "XY" } : {}),
    },
    subjects: targetIds.map(subject),
    ...(q.corridor ? { corridor: corridor(q.corridor) } : {}),
  };
}
