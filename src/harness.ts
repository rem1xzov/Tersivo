import {terrainEvidence} from "./world-terrain";
import { observation, evaluateExtras, testDiagnostic } from "./playtest-observe";
import { expandPlaces, worldCatalog } from "./semantic-catalog";
import { z } from "zod";
import { semanticPage, FRAME } from "./semantic-scene";
import { queryShape, playtestShape, previewShape, batchShape } from "./harness-schema";
import { Game } from "./simulation";
import { compile } from "./compile";

const rounded = (n: number) => Number(n.toFixed(3));
const vector = (a: number[]) => a.map(rounded);
export const queryScene = semanticPage;
export function batch(scene, revision, request) {
  const a = z.object(batchShape).strict().parse(request);
  if (revision !== a.revision)
    throw Error("Scene changed. Read scene_query again.");
  return { results: scene.batch(expandPlaces(a.actions)), revision: revision + 1 };
}
export function playtest(rows, request) {
  const a = z.object(playtestShape).strict().parse(request);
  const n = a.steps.reduce((sum, s) => sum + s.frames, 0);
  if (n > 240) throw Error("Maximum total is 240 frames");
  if (rows.length > 256)
    throw Error("Playtest preview supports up to 256 entities");
  const copy = structuredClone(rows);
  const start = performance.now();
  let game:Game, code;
  try { code = compile(copy); } catch(e) { return testDiagnostic(e,"compile",0); }
  try { game = new Game(copy,code,true); } catch(e) { return testDiagnostic(e,"start",0); }
  let frames = 0;
  const trace=[], seen = new Set<string>();

  try {

    for (const step of a.steps) {
      game.keys = new Set(step.keys);
      for (let i = 0; i < step.frames && !game.result; i++) {
        if (performance.now() - start > 1200)
          throw Error(
            "Playtest time budget reached; use fewer frames or objects.",
          );
        game.step(1 / 60);
        frames++;
        if (a.expect?.event && !seen.has(a.expect.event)) {
          const r=(game as any).rpg;
          // Only track the requested event, including transient events before the last step.
          const events = r?.events || [];
          if(events.some(e => e.type===a.expect.event)) seen.add(a.expect.event);
        }
      }
      const at = game.status() as any;
      trace.push({frame:frames,score:at.score,player:game.player?vector(game.player.p):null,
        ...(at.rpg?{hp:at.rpg.hp}:{}),...(at.character?{motion:at.character.motion}:{})});
      if(game.result)break;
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
    const extra=evaluateExtras(a.expect,s,game,seen); Object.assign(checks,extra.checks);
    return {
      complete:true, trace, ...observation(game,s), observed:extra.details,
      meters: Object.fromEntries(Object.entries(s.meters).slice(0,16)), metersTotal:Object.keys(s.meters).length,
      clock: s.clock,
      frames,
      result,
      score: s.score,
      total: s.total,
      flags:flags.slice(0,16),flagsTotal:flags.length,
      checks,
      passed: Object.keys(checks).length
        ? Object.values(checks).every(Boolean)
        : null,
    };
  } catch(e) { return testDiagnostic(e,"step",frames); } finally {
    game.close();
  }
}

// MCP may preview an entire candidate batch, including new script sources, on a private scratch scene.
export function previewPlaytest(scene, revision:number, raw, create) {
  const {preview,...test}=z.object(previewShape).strict().parse(raw);
  if(!preview) return playtest(scene.rows(),test);
  if(preview.revision!==revision) throw Error("Scene changed. Read scene_query again.");
  if(scene.items.size>256) throw Error("Playtest preview supports up to 256 entities");
  const stages="stages" in preview ? preview.stages.map(s=>({...s,actions:expandPlaces(s.actions)})):null;
  if(stages){
    const all=stages.flatMap(s=>s.actions), frames=t=>t.steps.reduce((n,s)=>n+s.frames,0);
    if(all.length>25)throw Error("At most 25 expanded actions across preview stages");
    if(frames(test)+stages.reduce((n,s)=>n+(s.test?frames(s.test):0),0)>240)throw Error("Maximum combined requested is 240 preview frames");
    // External tools already authorize per-call candidate edits, including deletion.
    // This tool never commits them and sends no model/provider requests. Do not silently skip failed assertions.
    const scratch=create(),checks=[],edits=[];
    function observe(spec,stage,regression){const report=playtest(scratch.rows(),spec);checks.push({stage,regression,report});return report;}
    try {
      for(const [index,s] of stages.entries()){
        edits.push(...scratch.batch(s.actions));
        if(scratch.rows().length>256)throw Error("Playtest preview supports up to 256 entities");
        if(s.test){const report=observe(s.test,index+1,false);if(report.passed!==true || report.complete===false)return {...report,passed:false,revision,preview:true,edits,stages:checks};}
      }
      for(const [index,s] of stages.entries())if(s.test){const report=observe(s.test,index+1,true);if(report.passed!==true||report.complete===false)return {...report,passed:false,revision,preview:true,edits,stages:checks};}
      return {...playtest(scratch.rows(),test),revision,preview:true,edits,stages:checks};
    }finally{scratch.close();}
  }
  const scratch=create();
  try {
    const {results}=batch(scratch,revision,preview);
    return {...playtest(scratch.rows(),test),revision,preview:true,edits:results};
  } finally { scratch.close(); }
}

// Give a small text model a useful page instead of serializing a 2,000-entity level.
// Rank named/#id matches first, then gameplay entities. Truncation is always explicit.
export function editContext(
  rows,
  prompt: string,
  assets,
  collisions,
  playing,
  meta: any = {},
  options: {compact?:boolean;ids?:number[]} = {},
) {
  const tokens = prompt.toLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu) || [];
  const ids = new Set([...prompt.matchAll(/#(\d+)/g)].map((x) => Number(x[1])));
  const focus = new Map((options.ids??[]).slice(0,32).map((id,n)=>[id,32-n]));
  const rank = (o) =>
    (focus.has(o.id)?20000+focus.get(o.id)!*20:0) +
    (ids.has(o.id) ? 10000 : 0) +
    tokens
      .slice(0, 40)
      .reduce(
        (n, t) => n + (String(o.name).toLowerCase().includes(t) ? 50 : 0),
        0,
      ) +
    (o.role && o.role !== "None" ? 5 : 0) + (o.rpg ? 4 : 0);
  const ordered = rows
    .map((o) => [o, rank(o)])
    .sort((a, b) => b[1] - a[1] || a[0].id - b[0].id);
  const pageSize = options.compact ? 14 : 20;
  const budget = options.compact ? 4200 : 8500;
  const idsForPage = ordered.slice(0, pageSize).map(([o]) => o.id);
  const page = semanticPage(
      rows,
      meta.revision ?? 0,
      { ids: idsForPage, limit: pageSize },
      meta,
    ),
    world = new Map(page.objects.map((o) => [o.id, o.world])),
    objects = [];
  let bytes = 0;
  for (const [o] of ordered.slice(0, pageSize)) {
    const entry: any = { id: o.id, name: o.name, kind: o.kind, p: o.p };
    if (o.r.some(Boolean)) entry.r = o.r;
    if (o.s.some((n) => n !== 1)) entry.s = o.s;
    if (o.parent) {
      entry.parent = o.parent;
      entry.world = world.get(o.id);
    }
    for (const k of [
      "color",
      "asset",
      "texture",
      "rpg",
      "character3d",
      "collider3d",
      "camera2d",
      "sprite2d",
      "door",
      "trigger",
    ])
      if (o[k]) entry[k] = o[k];
    if(o.terrain)entry.terrain=terrainEvidence(o);
    if (o.tilemap2d)
      entry.tilemap2d = {
        rows: o.tilemap2d.cells.length,
        columns: o.tilemap2d.cells[0]?.length,
        size: o.tilemap2d.size,
      };
    if (o.body && o.body !== "Off") entry.body = o.body;
    if (o.role && o.role !== "None") {
      entry.role = o.role;
      entry.speed = o.speed;
    }
    if (o.script) entry.scriptOmittedChars = o.script.length;
    const n = Buffer.byteLength(JSON.stringify(entry));
    if (bytes + n > budget) continue;
    objects.push(entry);
    bytes += n;
  }
  return {
    ...meta,
    frame: FRAME,
    worldKit:worldCatalog.map(({key,description,size,id,tags,placement,collider})=> options.compact ? {key,id} : {key,description,size,tags,placement,hasAuthoredCollider:!!collider}),
    objects,
    totalObjects: rows.length,
    omittedObjects: rows.length - objects.length,
    assets: assets
      .slice(0, options.compact?8:16)
      .map((a) => ({id:a.id,type:a.type,name:String(a.name).slice(0,80),
        ...(a.source && a.type==="Model"? {source:a.source, tags:a.tags?.slice(0,8)??[], nominalSize:a.nominalSize??null,placement:a.placement??"asset-origin",hasAuthoredCollider:!!a.collider}: {})})),
    omittedAssets: Math.max(0, assets.length - (options.compact?8:16)),
    collisions: collisions.slice(-8),
    playing,
  };
}
