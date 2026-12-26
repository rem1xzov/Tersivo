import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from "three";

// Editor, exported game, and text/script queries share scene units and local YXZ degrees.
function localRotation(r: number[], target: Euler) {
  const rad = Math.PI / 180;
  return target.set(r[0] * rad, r[1] * rad, r[2] * rad, "YXZ");
}
export function syncNodeTransform(node: Object3D, row: any) {
  node.position.fromArray(row.p);
  localRotation(row.r, node.rotation);
  node.scale.fromArray(row.s);
}

// Unlike a transform snapshot, visibility can change inside a tick when
// a pickup is collected. Read the live hidden set on each behavior dispatch.
export function visibleInHierarchy(row: any, rows: ReadonlyMap<number, any>, hidden: ReadonlySet<number>) {
  for (let depth = 0; depth <= 64; depth++) {
    if (!row || hidden.has(row.id)) return false;
    if (row.parent == null) return true;
    row = rows.get(row.parent);
  }
  return false;
}

type Entry = { matrix: Matrix4; depth: number };
/** Per-snapshot resolver. A hidden or invalid ancestor invalidates its whole subtree.
 * Results (including misses) are cached only for this snapshot. Callers must not mutate matrices. */
export function worldTransforms(rows: ReadonlyMap<number, any>, hidden?: ReadonlySet<number>) {
  const cache = new Map<number, Entry | null>();
  const euler = new Euler(), q = new Quaternion(), p = new Vector3(), s = new Vector3();
  function get(id: number): Matrix4 | null {
    if (cache.has(id)) return cache.get(id)?.matrix ?? null;
    const path = [], seen = new Set<number>();
    let cur: number | null = id;
    let base: Entry | null = null;
    while (cur !== null) {
      if (cache.has(cur)) {
        base = cache.get(cur)!;
        if (!base) return invalidate();
        break;
      }
      const row = rows.get(cur);
      // Do not poison an otherwise valid ancestor when the leaf is >64 links deep.
      if (path.length > 64) { cache.set(id, null); return null; }
      if (!row || hidden?.has(cur) || seen.has(cur)) return invalidate();
      path.push(row); seen.add(cur); cur = row.parent ?? null;
    }
    for (let i = path.length - 1; i >= 0; i--) {
      const row = path[i], depth: number = (base?.depth ?? -1) + 1;
      if (depth > 64) { cache.set(id, null); return null; }
      const matrix = new Matrix4().compose(p.fromArray(row.p),
        q.setFromEuler(localRotation(row.r, euler)), s.fromArray(row.s));
      if (base) matrix.premultiply(base.matrix);
      if (!matrix.elements.every(Number.isFinite)) {
        for (let j = 0; j <= i; j++) cache.set(path[j].id, null);
        return null;
      }
      base = { matrix, depth }; cache.set(row.id, base);
    }
    return base?.matrix ?? null;
    function invalidate(): null {
      for (const o of path) cache.set(o.id, null);
      cache.set(id, null); return null;
    }
  }
  return get;
}
