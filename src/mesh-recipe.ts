// A procedural model is data, never code. Its row uses the same scene edits,
// transforms, persistence and history as imported models. No filesystem reads.
import { Box3, Matrix4, Object3D, Vector3 } from "three";
import { z } from "zod";
import { syncNodeTransform } from "./world-transform";

const bounded = (lo: number, hi: number) => z.number().min(lo).max(hi);
const axis = bounded(-100, 100),
  size = bounded(0.01, 100),
  unit = bounded(0, 1);
const xyz = (v: z.ZodNumber) => z.tuple([v, v, v]);
const coordinates = z.tuple([axis, axis]);
type Point = [number, number];
const eps = 1e-8;
const cross = (a: Point, b: Point, c: Point) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const on = (a: Point, b: Point, c: Point) =>
  Math.abs(cross(a, b, c)) <= eps &&
  c.every(
    (v, i) =>
      v >= Math.min(a[i], b[i]) - eps && v <= Math.max(a[i], b[i]) + eps,
  );
function intersects(a: Point, b: Point, c: Point, d: Point) {
  const x = cross(a, b, c),
    y = cross(a, b, d),
    u = cross(c, d, a),
    v = cross(c, d, b);
  return (
    (((x > eps && y < -eps) || (x < -eps && y > eps)) &&
      ((u > eps && v < -eps) || (u < -eps && v > eps))) ||
    on(a, b, c) ||
    on(a, b, d) ||
    on(c, d, a) ||
    on(c, d, b)
  );
}
function simplePolygon(p: Point[]) {
  // Reject invalid sizes *before* walking edge pairs (even on malformed input).
  const n = p.length;
  if (n < 3 || n > 16) return false;
  let area = 0;
  for (let i = 0; i < n; ++i) {
    const a = p[i],
      b = p[(i + 1) % n],
      c = p[(i + 2) % n];
    if (Math.abs(cross(a, b, c)) <= eps) return false;
    area += a[0] * b[1] - b[0] * a[1];
    for (let j = i + 2; j < n; ++j) {
      if (i === 0 && j === n - 1) continue; // adjacent closing edge
      if (intersects(a, b, p[j], p[(j + 1) % n])) return false;
    }
  }
  return Math.abs(area) > eps;
}
const appearance = {
  p: xyz(axis).optional(),
  r: xyz(bounded(-3600, 3600)).optional(),
  s: xyz(size).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  roughness: unit.optional(),
  metalness: unit.optional(),
};
const part = z.discriminatedUnion("shape", [
  z.object({ shape: z.literal("box"), ...appearance }).strict(),
  z.object({ shape: z.literal("sphere"), ...appearance }).strict(),
  z
    .object({
      shape: z.literal("lathe"),
      ...appearance,
      profile: z
        .array(z.tuple([bounded(0, 100), axis]))
        .min(2)
        .max(16)
        .refine(
          (p) =>
            p.length >= 2 &&
            p.length <= 16 &&
            p.some((x) => x[0] > 0) &&
            p.every((x, i) => i === 0 || x[1] > p[i - 1][1]) &&
            p.slice(1, -1).every((x) => x[0] > 0),
          "Lathe profile needs ascending heights, a nonzero radius, and no internal zero-radius ring.",
        ),
      segments: z.number().int().min(3).max(32).optional(),
    })
    .strict(),
  z
    .object({
      shape: z.literal("extrude"),
      ...appearance,
      outline: z
        .array(coordinates)
        .min(3)
        .max(16)
        .refine(
          simplePolygon,
          "Extrusion outline must be a simple polygon with distinct, non-collinear corners.",
        ),
      depth: size,
    })
    .strict(),
]);
export type MeshPart = z.infer<typeof part>;
export const meshLimits = {
  parts: 16,
  triangles: 4096,
  sceneParts: 512,
  sceneTriangles: 65536,
} as const;
// Maximum triangle count actually emitted, including degenerate cap/axis faces.
export function partTriangles(p: MeshPart): number {
  switch (p.shape) {
    case "box":
      return 12;
    case "sphere":
      return 2 * 16 * (12 - 1);
    case "extrude":
      return 4 * p.outline.length - 4;
    case "lathe":
      return p.profile.length < 2
        ? 0
        : 2 *
            (p.segments ?? 12) *
            (p.profile.length -
              1 +
              Number(p.profile[0][0] > 0) +
              Number(p.profile.at(-1)![0] > 0));
  }
}
export const meshSchema = z
  .object({ parts: z.array(part).min(1).max(meshLimits.parts) })
  .strict()
  .refine(
    (m) =>
      m.parts.length <= meshLimits.parts &&
      m.parts.reduce((n, p) => n + partTriangles(p), 0) <= meshLimits.triangles,
    "Procedural mesh exceeds its triangle budget.",
  );
export type MeshRecipe = z.infer<typeof meshSchema>;
export function recipeSummary(m: MeshRecipe) {
  return {
    parts: m.parts.length,
    trianglesMax: m.parts.reduce((n, p) => n + partTriangles(p), 0),
  };
}
export function checkRecipeBudget(
  rows: Iterable<[number, any]>,
  exceptId?: number,
  extra?: MeshRecipe,
) {
  let parts = 0,
    triangles = 0;
  const count = (mesh: MeshRecipe) => {
    const s = recipeSummary(mesh);
    parts += s.parts;
    triangles += s.trianglesMax;
  };
  if (extra) count(extra);
  for (const [id, o] of rows) if (o.mesh && id !== exceptId) count(o.mesh);
  if (parts > meshLimits.sceneParts || triangles > meshLimits.sceneTriangles)
    throw Error("Procedural scene geometry budget exceeded.");
}
export function validateRecipeSource(o: any) {
  if (!o.mesh) return;
  if (
    o.kind !== "Model" ||
    o.asset ||
    o.sprite2d ||
    o.tilemap2d ||
    o.camera2d ||
    o.terrain ||
    o.animation
  )
    throw Error(
      "Procedural geometry requires a Model with no imported asset, clip, or alternate visual component.",
    );
  if ((o.role === "Player" || (o.body && o.body !== "Off")) && !o.collider3d)
    throw Error(
      "A physical procedural model requires explicit collider3d parts; visible geometry does not create collision.",
    );
}
export function setPartTransform(node: Object3D, part: MeshPart) {
  syncNodeTransform(node, {
    p: part.p ?? [0, 0, 0],
    r: part.r ?? [0, 0, 0],
    s: part.s ?? [1, 1, 1],
  });
}
// Enclosing visual AABB, deliberately not a hole test, collider or watertightness proof.
export function recipeWorldBounds(
  mesh: MeshRecipe,
  world: Matrix4 = new Matrix4(),
): Box3 {
  const bounds = new Box3(),
    node = new Object3D(),
    matrix = new Matrix4();
  for (const p of mesh.parts) {
    const min = new Vector3(-0.5, -0.5, -0.5),
      max = new Vector3(0.5, 0.5, 0.5);
    if (p.shape === "lathe") {
      const radius = Math.max(...p.profile.map(([r]) => r));
      min.set(-radius, p.profile[0][1], -radius);
      max.set(radius, p.profile.at(-1)![1], radius);
    } else if (p.shape === "extrude") {
      const xs = p.outline.map(([x]) => x),
        ys = p.outline.map(([, y]) => y);
      min.set(Math.min(...xs), Math.min(...ys), -p.depth / 2);
      max.set(Math.max(...xs), Math.max(...ys), p.depth / 2);
    }
    setPartTransform(node, p);
    node.updateMatrix();
    bounds.union(
      new Box3(min, max).applyMatrix4(
        matrix.multiplyMatrices(world, node.matrix),
      ),
    );
  }
  return bounds;
}
// A user-selected proxy for the inspector. Reject dimensions the existing
// compound-collider contract cannot represent rather than silently clamping.
export function enclosingBoxCollider(mesh: MeshRecipe) {
  const box = recipeWorldBounds(mesh),
    size = box.getSize(new Vector3()).toArray(),
    offset = box.getCenter(new Vector3()).toArray();
  if (
    size.some((n) => n < 0.01 || n > 100) ||
    offset.some((n) => Math.abs(n) > 100)
  )
    return null;
  return { parts: [{ shape: "box" as const, size, offset }] };
}
export const recipeGuide =
  'For original geometry create kind:"Model" with mesh:{parts:[...]} instead of an asset UUID. Up to 16 parts: shape:"box"|"sphere" (unit size), "lathe" with profile:[[radius,y],...] in ascending y and optional segments:3..32, or "extrude" with simple outline:[[x,y],...] and depth, centered along Z. Each part accepts local p,r,s, color, roughness,metalness. Geometry is visual; add an explicit collider3d for physics.';
