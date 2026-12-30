import { isDeepStrictEqual as equal } from "node:util";
import { z } from "zod";
import { contactRadius } from "./gameplay-rules";
import { playtestShape } from "./harness-schema";
import { requiresExactArrival } from "./requirement-evidence";
export {proposeEvidenceCorrection} from "./evidence-test-correction";

const shape = z.object(playtestShape).strict();
const terminal = (v: unknown) => v === "win" || v === "lose";
const object = (v: any) => v !== null && typeof v === "object" && !Array.isArray(v);
const keysOnly = (v: any, names: string[]) => object(v) && Object.keys(v).every(k => names.includes(k));

// A missing input field is unambiguous only for a position-only observation on a
// static edit. Never infer idle for a game, an unknown action or a waypoint.
function staticPositionTest(test: any) {
  return object(test) && keysOnly(test, ["steps", "expect"]) &&
    Array.isArray(test.steps) && test.steps.length > 0 &&
    keysOnly(test.expect, ["objectAt", "playerAt"]) &&
    Object.keys(test.expect).length === 1 &&
    test.steps.every(s => keysOnly(s, ["keys", "frames"]) &&
      Number.isInteger(s.frames) && s.frames > 0 &&
      (!Object.hasOwn(s, "keys") || (Array.isArray(s.keys) && s.keys.length === 0)));
}
function positionAction(actions: any[]) {
  return Array.isArray(actions) && actions.length === 1 &&
    keysOnly(actions[0], ["op", "id", "p"]) && actions[0].op === "set" &&
    Number.isSafeInteger(actions[0].id) && Array.isArray(actions[0].p) &&
    actions[0].p.length === 3 && actions[0].p.every(Number.isFinite)
    ? actions[0] : null;
}
const staticScene = (rows: any[]) =>
  !rows.some(o => o.role && o.role !== "None" || o.script || o.rpg || o.timeline ||
    o.spin || o.trigger || o.body === "Dynamic");

// No script execution, no guessing targets and no altering other assertions.
// This is a candidate for *Review*, not an automatic approval.
export function positionTestCorrection(raw: any, rows: any[]) {
  if (!raw || Object.keys(raw).length !== 3 || !Object.hasOwn(raw,"message") ||
      !Object.hasOwn(raw,"actions") || !Object.hasOwn(raw,"test") ||
      !staticScene(rows)) return;
  // Validate a lone step observation like a final observation, but never
  // relocate the assertion or infer keys for any other gameplay input.
  const step=raw.test?.steps?.[0];
  const inline=keysOnly(raw.test,["steps"]) && Array.isArray(raw.test.steps) &&
    raw.test.steps.length===1 && keysOnly(step,["frames","expect"]) &&
    keysOnly(step.expect,["objectAt"]) && !!step.expect.objectAt;
  const observer=inline?{steps:[{frames:step.frames}],expect:step.expect}:raw.test;
  if(!staticPositionTest(observer))return;
  const action = positionAction(raw.actions);
  const target = action && rows.find(o => o.id === action.id);
  if (!target || target.parent || !["Cube","Sphere","Model","Group"].includes(target.kind)) return;
  const test = structuredClone(raw.test);
  const change: string[] = [];
  if (test.steps.some(s => !Object.hasOwn(s,"keys"))) {
    test.steps.forEach(s => { if (!Object.hasOwn(s,"keys")) s.keys = []; });
    change.push("Made a static position observation explicitly idle.");
  }
  if (test.expect?.playerAt) {
    const wanted = test.expect.playerAt;
    if (!keysOnly(wanted,["p","tolerance"]) || !equal(wanted.p, action.p)) return;
    // The test used the player observer to check the exact single edited root
    // position on a scene with no player. Suggest the object's own observer.
    test.expect = { objectAt: { id: target.id, space:"world", p:wanted.p, tolerance:wanted.tolerance } };
    change.push("Suggested observing the edited object rather than a nonexistent player. Verify the target.");
  } else {
    const wanted = observer.expect?.objectAt;
    if (!wanted || !equal(wanted.p, action.p) ||
        (wanted.id !== target.id && (wanted.name !== target.name ||
          rows.filter(o => o.name === wanted.name).length !== 1))) return;
  }
  if (!change.length || !shape.safeParse(test).success) return;
  return { test, original: structuredClone(raw.test), details:change };
}

// A moveTo ending early is a strict route failure. If the expected game outcome
// and *all* other checks passed on a straight, ordinary walk, offer a *new*
// contact test with the same input time and all original expectations. Never
// change any authored action or the meaning of an already approved test.
export function contactTestCorrection(test: any, rows: any[], report: any, request: string) {
  if (!report?.complete || report?.testIssue?.code !== "terminal_before_waypoint" ||
      !terminal(report.result) ||
      rows.some(o => o.script || o.rpg || o.character3d || o.camera2d || o.tilemap2d ||
        o.timeline || o.spin) ||
      // Explicit arrival requirements should not be converted into contact checks.
      // This negative check is deliberately broad, not a proof of user intent.
      requiresExactArrival(request) ||
      !/collect|pickup|hazard|contact|touch|соб(е|и)р|подбер|ловуш|касани|контакт/i.test(request)) return;
  const i = report.testIssue.step - 1;
  const step = test.steps[i];
  const last = report.trace?.at(-1);
  const failed = Object.entries(report.checks ?? {}).filter(([,v]) => v === false);
  if (!step?.moveTo || step.moveTo.run || last?.step !== i+1 ||
      failed.length !== 1 || failed[0][0] !== "step"+(i+1)+".reached" ||
      last.route?.status !== "game_ended" ||
      (step.expect?.result ?? test.expect?.result) !== report.result) return;
  // The trace contains the actual start for later segments, not guessed path
  // geometry. First segment begins at the authored player root position.
  const start = i === 0 ? rows.find(o=>o.role==="Player")?.p : report.trace[i-1]?.player;
  const target = step.moveTo.p;
  const goalRole = report.result === "win" ? "Pickup" : "Hazard";
  const actor = rows.find(o=>o.role==="Player"),
    goals = rows.filter(o=>o.role===goalRole && !o.parent && equal(o.p,target));
  if (goals.length!==1 || !actor?.s || !goals[0].s || !Array.isArray(last.player) ||
      Math.hypot(...last.player.map((v,i)=>v-target[i])) > contactRadius(goals[0],actor)+.002 ||
      (goalRole === "Pickup" && !(report.score > 0)) ||
      (goalRole === "Hazard" && last.player[1] < -6)) return;
  if (!Array.isArray(start) || start.length !== 3 ||
      !Array.isArray(target) || target.length !== 3 ||
      !Number.isFinite(target[1]) || !Number.isFinite(start[1])) return;
  const delta = [target[0]-start[0],target[2]-start[2]];
  const axis = delta.findIndex(d => Math.abs(d) > .02);
  if (axis < 0 || Math.abs(delta[1-axis]) > .02) return;
  const keys = [axis === 0 ? (delta[axis] > 0 ? "KeyD":"KeyA") : (delta[axis] > 0 ? "KeyS":"KeyW")];
  const replaced = structuredClone(test);
  const {moveTo: _old, ...preserved} = replaced.steps[i];
  replaced.steps[i] = {...preserved, keys};
  if (!shape.safeParse(replaced).success) return;
  return {
    test:replaced, original:structuredClone(test),
    details:["Suggested a contact-input test instead of the failed waypoint. This no longer asserts arrival at that waypoint. Verify this change."],
  };
}
