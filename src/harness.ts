import { terminalIssue } from "./terminal-test";
import { tileSummary } from "./tilemap";
import {timelineSummary} from "./timeline";
import { resolveLayout } from "./layout";
import { requiredInputStep } from "./playtest-spec";
import { driveStep } from "./playtest-drive";
import {terrainEvidence} from "./world-terrain";
import { observation, checkPlayback, testDiagnostic } from "./playtest-observe";
import { expandPlaces } from "./semantic-catalog";
import { sceneRetrieval, assetPage, authoredSignals } from "./context-retrieval";
import { recipeSummary } from "./mesh-recipe";
import { z } from "zod";
import { semanticPage, FRAME } from "./semantic-scene";
import { queryShape, playtestShape, previewShape, batchShape } from "./harness-schema";
import { Game } from "./simulation";
import { compile } from "./compile";

const rounded = (n: number) => Number(n.toFixed(3));
const vector = (a: number[]) => a.map(rounded);
export {queryScene} from "./scene-sync";
export function batch(scene, revision, request) {
  const a = z.object(batchShape).strict().parse(request);
  if (revision !== a.revision)
    throw Error("Scene changed. Read scene_query again.");
  return { results: scene.batch(resolveLayout(() => scene.rows(), expandPlaces(a.actions), scene.next)), revision: revision + 1 };
}
export function playtest(rows, request) {
  const a = z.object(playtestShape).strict().parse(request);
  const n = a.steps.reduce((sum, s) => sum + s.frames, 0);
  if (n > 240) throw Error("Maximum total is 240 frames");
  if (rows.length > 256)
    throw Error("Playtest preview supports up to 256 entities");
  const copy = structuredClone(rows);
  const start = performance.now();
  let game: Game, code;
  try {
    code = compile(copy);
  } catch (e) {
    return testDiagnostic(e, "compile", 0);
  }
  let frames = 0;
  const routeFlags=new Set(copy.flatMap(o=>o.trigger?.finish&&o.trigger?.require?[o.trigger.require]:[]));
  const trace = [],
    seen = new Set<string>(),
    checks: Record<string, boolean> = {};
  const wanted = new Set(
    [a.expect?.event, ...a.steps.map((s) => s.expect?.event)].filter(Boolean),
  );
  let segmentEvents = new Set<string>(),
    stopped = false;
  // Subscribe only to the requested event names, at emission (the public RPG
  // journal is truncated; using it here could miss an event in a busy tick).
  const watch = !wanted.size
    ? undefined
    : (type: string) => {
        if (wanted.has(type)) {
          segmentEvents.add(type);
          seen.add(type);
        }
      };
  try {
    game = new Game(copy, code, true, watch);
  } catch (e) {
    return testDiagnostic(e, "start", 0);
  }
  try {
    for (const [index, step] of a.steps.entries()) {
      // A nonempty input segment is part of the specified route, even without
      // its own assertion. Only pure, unasserted waits can be skipped.
      const prefix = "step" + (index + 1);
      const required = requiredInputStep(step);
      if (stopped || game.result) {
        if (required) {
          checks[prefix + ".executed"] = false;
          trace.push({ step: index + 1, frame: frames, skipped: true });
        }
        continue;
      }
      segmentEvents = new Set<string>();
      const fromFrame = frames;
      const route = driveStep(game, step, () => {
        if (performance.now() - start > 1200)
          throw Error(
            "Playtest time budget reached; use fewer frames or objects.",
          );
        game.step(1 / 60);
        frames++;
      });
      const at = game.status() as any;
      const checkpoint = step.expect
        ? checkPlayback(step.expect, at, game, segmentEvents)
        : null;
      if (route) checks[prefix + ".reached"] = route.status === "reached";
      if (checkpoint)
        for (const [k, v] of Object.entries(checkpoint.checks))
          checks[prefix + "." + k] = v;
      const observedFlags=routeFlags.size?(at.flags??[]).filter(f=>routeFlags.has(f)).slice(0,16):[];
      trace.push({
        step: index + 1,
        fromFrame,
        frame: frames,
        score: at.score,
        ...(observedFlags.length ? {flags:observedFlags} : {}),
        player: game.player ? vector(game.player.p) : null,
        ...(at.rpg ? { hp: at.rpg.hp } : {}),
        ...(at.character ? { motion: at.character.motion } : {}),
        ...(route ? { route } : {}),
        ...(checkpoint
          ? { checks: checkpoint.checks, observed: checkpoint.details }
          : {}),
      });
      stopped =
        (route !== null && route.status !== "reached") ||
        (checkpoint !== null &&
          Object.values(checkpoint.checks).some((v) => !v));
    }
    const s = game.status();
    const extra = checkPlayback(a.expect, s, game, seen);
    Object.assign(checks, extra.checks);
    const result = extra.outcome,
      flags: string[] = (s as any).flags || [];
    const report = {
      complete: true,
      trace,
      ...observation(game, s),
      observed: extra.details,
      meters: Object.fromEntries(Object.entries(s.meters).slice(0, 16)),
      metersTotal: Object.keys(s.meters).length,
      clock: s.clock,
      frames,
      result,
      score: s.score,
      total: s.total,
      flags: flags.slice(0, 16),
      flagsTotal: flags.length,
      checks,
      passed: Object.keys(checks).length
        ? Object.values(checks).every(Boolean)
        : null,
    };
    const testIssue = terminalIssue(a,report);
    return testIssue ? {...report,testIssue} : report;
  } catch (e) {
    return testDiagnostic(e, "step", frames);
  } finally {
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
    const all=stages.flatMap(s=>s.actions.flatMap(a=>a.op==="layout" ? (a.mode==="group" ? [...a.ids, a] : a.ids) : [a])), frames=t=>t.steps.reduce((n,s)=>n+s.frames,0);
    if(all.length>25)throw Error("At most 25 expanded actions across preview stages");
    if(frames(test)+stages.reduce((n,s)=>n+(s.test?frames(s.test):0),0)>240)throw Error("Maximum combined requested is 240 preview frames");
    // External tools already authorize per-call candidate edits, including deletion.
    // This tool never commits them and sends no model/provider requests. Do not silently skip failed assertions.
    const scratch=create(),checks=[],edits=[];
    function observe(spec,stage,regression){const report=playtest(scratch.rows(),spec);checks.push({stage,regression,report});return report;}
    try {
      for(const [index,s] of stages.entries()){
        edits.push(...scratch.batch(resolveLayout(() => scratch.rows(),s.actions,scratch.next)));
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
  const retrieval = sceneRetrieval(rows, assets, prompt, meta.selectedId, options.ids);
  const pageSize = options.compact ? 10 : 20;
  const budget = options.compact ? 3500 : 7800;
  const ordered = retrieval.ranked.slice(0,pageSize);
  const idsForPage = ordered.map(({row})=>row.id);
  // Physics/placement evidence is useful for actual edit targets, not a bulk
  // scan of a scene just because it has objects. Respect the shared query's
  // coverage/uncertainty and keep the provider packet small.
  const subjects = ordered.filter(({row,relevance})=>relevance>0 && !["Light","Camera","Group"].includes(row.kind))
    .slice(0,2).map(({row})=>row.id);
  const page = semanticPage(rows,meta.revision ?? 0,
    { ids:idsForPage,limit:pageSize,...(subjects.length?{diagnostics:{subjects}}:{}) },meta) as any;
  const world = new Map(page.objects.map((o) => [o.id,o.world]));
  const objects:any[] = [];
  let bytes = 0;
  for (const {row:o,relevance} of ordered) {
    const entry: any = { id: o.id, name: o.name, kind: o.kind, p: o.p,...(o.tags?.length?{tags:o.tags}:{}) };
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
    if(o.timeline){
      entry.timeline=timelineSummary(o.timeline);
      // A deliberately requested object can include its complete, small graph.
      // Never truncate a graph and pass it off as something safe to overwrite.
      if(relevance>0){
        if(Buffer.byteLength(JSON.stringify(o.timeline))<=(options.compact?650:1500))entry.timelineGraph=o.timeline;
        else entry.timelineGraphOmitted=true;
      }
    }
    if(o.mesh)entry.meshSummary=recipeSummary(o.mesh);
    if (o.tilemap2d) entry.tilemap2d = tileSummary(o.tilemap2d);
    if (o.body && o.body !== "Off") entry.body = o.body;
    if (o.role && o.role !== "None") {
      entry.role = o.role;
      entry.speed = o.speed;
    }
    if (o.script) entry.scriptOmittedChars = o.script.length;
    const n = Buffer.byteLength(JSON.stringify(entry));
    if (bytes+n>budget) {
      // Do not silently drop a specifically requested entity if its optional
      // (e.g. RPG dialogue) metadata is too large for the rest of the page.
      const brief={id:o.id,name:o.name,kind:o.kind,p:o.p,detailsOmitted:true};
      const count=Buffer.byteLength(JSON.stringify(brief));
      if(bytes+count<=budget){ objects.push(brief); bytes+=count; }
      continue;
    }
    objects.push(entry);
    bytes += n;
  }
  return {
    ...meta,
    frame: FRAME,
    ...assetPage(retrieval,!!options.compact),
    ...authoredSignals(retrieval.ranked),
    ...(retrieval.evidence ? {relationEvidence:retrieval.evidence} : {}),
    ...(options.compact && options.ids ? {matchedIds:ordered.filter(x=>x.relevance>0).map(x=>x.row.id)} : {}),
    objects, totalObjects:rows.length, omittedObjects:rows.length-objects.length,
    ...(page.diagnostics ? {diagnostics:page.diagnostics} : {}),
    collisions: collisions.slice(-8),
    playing,
  };
}
