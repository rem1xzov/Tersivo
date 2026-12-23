import { z } from "zod";
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { queryShape, playtestShape, batchShape } from "./harness-schema";
import { Game } from "./simulation";
import { compile } from "./compile";
const deg = Math.PI / 180;
const rounded = (n: number) => Number(n.toFixed(3));
const vector = (a: number[]) => a.map(rounded);
export function queryScene(rows, revision, request = {}) {
  const q = z.object(queryShape).strict().parse(request);
  if (q.radius !== undefined && q.near === undefined)
    throw Error("radius requires near");
  const byId = new Map<number, any>(rows.map((o) => [o.id, o]));
  const cache = new Map<number, Matrix4>();
  function matrix(id: number): Matrix4 {
    if (cache.has(id)) return cache.get(id)!;
    const o = byId.get(id);
    if (!o) throw Error("Unknown entity " + id);
    const m = new Matrix4().compose(
      new Vector3(...o.p),
      new Quaternion().setFromEuler(
        new Euler(o.r[0] * deg, o.r[1] * deg, o.r[2] * deg, "YXZ"),
      ),
      new Vector3(...o.s),
    );
    if (o.parent) m.premultiply(matrix(o.parent));
    cache.set(id, m);
    return m;
  }
  const pos = (id: number) => new Vector3().setFromMatrixPosition(matrix(id));
  const origin = q.near === undefined ? null : pos(q.near);
  const items = rows
    .filter(
      (o) =>
        (!q.ids || q.ids.includes(o.id)) &&
        (!q.name || o.name?.toLowerCase().includes(q.name.toLowerCase())) &&
        (!q.kind || o.kind === q.kind) &&
        (!q.role || o.role === q.role) &&
        o.id !== q.near,
    )
    .map((o) => {
      const world = pos(o.id);
      return { o, world, distance: origin ? world.distanceTo(origin) : 0 };
    })
    .filter((x) => q.radius === undefined || x.distance <= q.radius)
    .sort((a, b) => a.distance - b.distance || a.o.id - b.o.id);
  const start = q.offset ?? 0,
    end = start + (q.limit ?? 12);
  return {
    revision,
    total: items.length,
    nextOffset: end < items.length ? end : null,
    objects: items.slice(start, end).map(({ o, world, distance }) => ({
      id: o.id,
      name: o.name,
      kind: o.kind,
      role: o.role ?? "None",
      parent: o.parent ?? null,
      world: vector(world.toArray()),
      ...(o.door ? { doorFlag: o.door.flag } : {}),
      ...(o.trigger ? { trigger: o.trigger.when } : {}),
      ...(origin ? { distance: rounded(distance) } : {}),
    })),
  };
}
export function batch(scene, revision, request) {
  const a = z.object(batchShape).strict().parse(request);
  if (revision !== a.revision)
    throw Error("Scene changed. Read scene_query again.");
  return { results: scene.batch(a.actions), revision: revision + 1 };
}
export function playtest(rows, request) {
  const a = z.object(playtestShape).strict().parse(request);
  const n = a.steps.reduce((sum, s) => sum + s.frames, 0);
  if (n > 240) throw Error("Maximum total is 240 frames");
  if (rows.length > 256)
    throw Error("Playtest preview supports up to 256 entities");
  const copy = structuredClone(rows);
  const start = performance.now();
  const game = new Game(copy, compile(copy));
  try {
    let frames = 0;
    for (const step of a.steps) {
      game.keys = new Set(step.keys);
      for (let i = 0; i < step.frames && !game.result; i++) {
        if (performance.now() - start > 1200)
          throw Error(
            "Playtest time budget reached; use fewer frames or objects.",
          );
        game.step(1 / 60);
        frames++;
      }
    }
    const s = game.status();
    const result =
      s.result === "You win"
        ? "win"
        : s.result === "Game over"
          ? "lose"
          : "running";
    const flags: string[] = (s as any).flags || [];
    const checks: Record<string, boolean> = {};
    if (a.expect?.result !== undefined)
      checks.result = a.expect.result === result;
    if (a.expect?.minScore !== undefined)
      checks.minScore = s.score >= a.expect.minScore;
    if (a.expect?.flag !== undefined)
      checks.flag = flags.includes(a.expect.flag);
    if (a.expect?.meter) {
      const { key, value } = a.expect.meter;
      checks.meter = Object.hasOwn(s.meters, key) && s.meters[key] === value;
    }
    return {
      meters: s.meters,
      clock: s.clock,
      frames,
      result,
      score: s.score,
      total: s.total,
      flags,
      player: game.player
        ? { id: game.player.id, p: vector(game.player.p) }
        : null,
      checks,
      passed: Object.keys(checks).length
        ? Object.values(checks).every(Boolean)
        : null,
    };
  } finally {
    game.close();
  }
}

// Give a small text model a useful page instead of serializing a 2,000-entity level.
// Rank named/#id matches first, then gameplay entities. Truncation is always explicit.
export function editContext(rows, prompt: string, assets, collisions, playing) {
  const tokens = prompt.toLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu) || [];
  const ids = new Set([...prompt.matchAll(/#(\d+)/g)].map((x) => Number(x[1])));
  const rank = (o) =>
    (ids.has(o.id) ? 10000 : 0) +
    tokens
      .slice(0, 40)
      .reduce(
        (n, t) => n + (String(o.name).toLowerCase().includes(t) ? 50 : 0),
        0,
      ) +
    (o.role && o.role !== "None" ? 5 : 0);
  const ordered = rows
    .map((o) => [o, rank(o)])
    .sort((a, b) => b[1] - a[1] || a[0].id - b[0].id);
  const objects = [];
  let budget = 18000;
  for (const [o] of ordered) {
    if (objects.length === 48) break;
    const { script, ...fields } = o;
    const row = {
      ...fields,
      ...(script
        ? script.length <= 1000
          ? { script }
          : { scriptOmittedChars: script.length }
        : {}),
    };
    for (const [k, v] of Object.entries(row))
      if (v === null || v === undefined || v === "") delete row[k];
    const size = JSON.stringify(row).length;
    if (size > budget) continue;
    objects.push(row);
    budget -= size;
  }
  return {
    objects,
    totalObjects: rows.length,
    omittedObjects: rows.length - objects.length,
    assets: assets.slice(0, 32),
    omittedAssets: Math.max(0, assets.length - 32),
    collisions: collisions.slice(-16),
    playing,
  };
}
