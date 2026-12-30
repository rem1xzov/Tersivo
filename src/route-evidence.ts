import { scenarioTests, framesOf } from "./autonomous-plan";
import { LIMITS } from "./agent-limits";
import { constrainsPlacement } from "./route-recovery";

// Advisory path coordinates are offsets in the horizontal plane, never scene
// edits. Only explicit per-leg timing and speed can define their scale.
const axes = [
  { key: "KeyA", delta: [-1, 0], word: /\bleft\b|влево|налево/iu },
  { key: "KeyD", delta: [1, 0], word: /\bright\b|вправо|направо/iu },
  { key: "KeyW", delta: [0, -1], word: /\bforwards?\b|впер[её]д/iu },
  { key: "KeyS", delta: [0, 1], word: /\bbackwards?\b|назад/iu },
];
function leg(text: string) {
  const directions = axes.filter((a) => a.word.test(text));
  const times = [
    ...text.matchAll(/(\d+(?:[.,]\d+)?|\bone)\s*(seconds?\b|frames?\b|секунд[а-я]*|кадр[а-я]*)/giu),
  ];
  if (directions.length !== 1 || times.length !== 1) return;
  const [, value, unit] = times[0];
  const frames =
    (value.toLowerCase() === "one" ? 1 : Number(value.replace(",", "."))) *
    (/seconds?|секунд/iu.test(unit) ? 60 : 1);
  if (!Number.isInteger(frames) || frames < 1) return;
  return { ...directions[0], step: { keys: [directions[0].key], frames } };
}

export function routeEvidence(request: string) {
  const text = request.normalize("NFKC");
  if (
    constrainsPlacement(text.replace(/скорост(?:ью|ь|и)/giu, "speed")) ||
    /jump|sprint|diagonal|teleport|obstacle|wall|static|collid|solid|physics|barrier|block|rigid|физик|тв[её]рд|барьер|блокир|прыж|бег|стен|препят|статич|коллизи/iu.test(
      text,
    )
  )
    return;
  const parts = text.split(/\bthen\b|затем|потом/iu);
  if (parts.length !== 2) return;
  const [first, rest] = parts;
  if (/\b(?:not|never|avoid|unless|instead)\b|(?:^|\s)не\s/iu.test(first)) return;
  const [last, ...tail] = rest.split(/[.!?](?!\d)/u);
  const wrong = tail.join(" ");
  const speeds = [
    ...text.matchAll(/(?:\bspeed|скорост(?:ь|ью|и))\s*(?:of|[:=])?\s*(\d+(?:[.,]\d+)?)/giu),
  ];
  const flags = [...first.matchAll(/(?:\bflag\b|флаг)\s+['"‘’«]?([A-Za-z][A-Za-z0-9_]{0,31})(?!\w)/giu)];
  if (
    speeds.length !== 1 ||
    flags.length !== 1 ||
    !/\bset(?:s|ting)?\b|устанавл|установи|зада[её]т/iu.test(first) ||
    !/\brequir|услови|требу/iu.test(last) ||
    !/\bwin\b|побед/iu.test(last) ||
    /\b(?:not|never|avoid)\b|(?:^|\s)не\s/iu.test(last)
  )
    return;
  const speed = Number(speeds[0][1].replace(",", ".")),
    flag = flags[0][1];
  if (speed < 0.1 || speed > 25 || !new RegExp("\\b" + flag + "\\b").test(last)) return;
  const a = leg(first),
    b = leg(last);
  if (!a || !b || a.delta[0] * b.delta[0] + a.delta[1] * b.delta[1] !== 0) return;
  if (
    !b.word.test(wrong) ||
    a.word.test(wrong) ||
    !/\b(?:first|alone)\b|сначала/iu.test(wrong) ||
    !/\b(?:not|cannot|never) win\b|победы нет|не побед/iu.test(wrong)
  )
    return;
  const tests = [
    {
      label: "Ordered route",
      steps: [{ ...a.step, expect: { flag, result: "running" } }, b.step],
      expect: { flag, result: "win" },
    },
    { label: "Second leg alone", steps: [b.step], expect: { result: "running" } },
  ];
  const parsed = scenarioTests.safeParse(tests);
  if (!parsed.success || tests.reduce((n, t) => n + framesOf(t), 0) > LIMITS.frames) return;
  const turn = a.delta.map((d) => (d * speed * a.step.frames) / 60);
  const finish = b.delta.map((d, i) => turn[i] + (d * speed * b.step.frames) / 60);
  return { flag, tests: parsed.data, walk: { speed, turnXZ: turn, finishXZ: finish } };
}

// A sensor accidentally made solid can shorten a leg. Try only new, plain
// trigger meshes. The caller must replay every unmodified scenario and check
// the flag at the turn before exposing a body change for explicit Review.
export function blockingSensors(plan: any, rows: any[], base: any[], samples: any[], request: string) {
  if (
    plan.stages ||
    !plan.tests ||
    samples.length !== 2 ||
    base.some((o) => o.trigger) ||
    rows.some(
      (o) =>
        o.script ||
        o.rpg ||
        o.timeline ||
        o.character3d ||
        o.camera2d ||
        o.door ||
        o.tilemap2d ||
        o.role === "Hazard" ||
        o.role === "Pickup",
    )
  )
    return;
  const evidence = routeEvidence(request);
  if (!evidence || plan.actions.some((a) => a.op === "set" && a.body === "Static")) return;
  const { flag, tests, walk } = evidence;
  const matches = (s: any, i: number) =>
    s.test.steps.length === tests[i].steps.length &&
    s.test.steps.every(
      (step: any, j: number) =>
        step.keys?.length === 1 &&
        step.keys[0] === tests[i].steps[j].keys[0] &&
        step.frames === tests[i].steps[j].frames,
    );
  const path = samples.find((s) => matches(s, 0)),
    wrong = samples.find((s) => matches(s, 1));
  if (
    !path ||
    !wrong ||
    path.test.expect?.result !== "win" ||
    wrong.test.expect?.result !== "running" ||
    !wrong.report.complete ||
    !wrong.report.passed ||
    !path.report.complete ||
    path.report.passed !== false ||
    path.report.testIssue ||
    path.report.result !== "running" ||
    !path.report.trace?.[0]?.flags?.includes(flag)
  )
    return;
  const players = rows.filter((o) => o.role === "Player"),
    player = players[0];
  const spawn = base.find((o) => o.id === player?.id);
  if (
    players.length !== 1 ||
    !spawn ||
    player.parent ||
    player.speed !== walk.speed ||
    player.p.some((n: number, i: number) => n !== spawn.p[i])
  )
    return;
  const point = path.report.trace[0].player;
  if (
    !Array.isArray(point) ||
    Math.hypot(point[0] - player.p[0], point[2] - player.p[2]) + 0.05 >= Math.hypot(...walk.turnXZ)
  )
    return;
  const linked = plan.actions.flatMap((a: any, i: number) => (a.trigger ? [i] : []));
  if (linked.length !== 2 || rows.filter((o) => o.trigger).length !== 2) return;
  const sensors = linked.map((i: number) => plan.actions[i]);
  if (
    !sensors.some((a) => a.trigger.set === flag && !a.trigger.finish && !a.trigger.require) ||
    !sensors.some((a) => a.trigger.require === flag && a.trigger.finish === "win" && !a.trigger.set)
  )
    return;
  if (
    sensors.some(
      (a) =>
        a.op !== "create" ||
        !["Cube", "Sphere"].includes(a.kind) ||
        a.parent ||
        a.collider3d ||
        (a.role && a.role !== "None") ||
        a.trigger.when !== "enter" ||
        Object.keys(a.trigger).some(
          (k) => !["when", "radius", "set", "require", "finish", "once", "message"].includes(k),
        ) ||
        !["Off", "Static"].includes(a.body ?? "Off"),
    )
  )
    return;
  if (rows.some((o) => o.spin || (o.body === "Dynamic" && o.role !== "Player"))) return;
  const indices = linked.filter((i: number) => plan.actions[i].body === "Static");
  return indices.some((i: number) => plan.actions[i].trigger.set === flag) ? indices : undefined;
}
