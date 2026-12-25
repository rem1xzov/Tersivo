import { motionNames, type Motion } from "./character3d";
const aliases: Record<Motion, RegExp> = {
  idle: /idle|stand|rest/i,
  walk: /walk|stroll/i,
  run: /run|sprint|jog/i,
  jump: /jump|leap|airborne/i,
};
// Explicit bindings win; named clips can work out of the box. Never fabricate
// missing animations. An unavailable run or jump falls back to a real clip.
export function locomotionIndices(
  clips: any[],
  configured?: Partial<Record<Motion, number>>,
  base = 0,
) {
  const available = (n: unknown): n is number =>
    Number.isInteger(n) && !!clips[n as number];
  const map: any = {};
  for (const name of motionNames) {
    const custom = configured?.[name],
      found = clips.findIndex((c) => aliases[name].test(c.name));
    map[name] = available(custom)
      ? custom
      : available(found)
        ? found
        : undefined;
  }
  map.idle ??= available(base) ? base : 0;
  map.walk ??= map.idle;
  map.run ??= map.walk;
  map.jump ??= map.idle;
  return map as Record<Motion, number>;
}
export function moveClip(a: any, time: number, motion?: Motion) {
  if (!a.motionIndices) {
    if (a.last !== time) {
      a.mixer.setTime(Math.max(0, time) * a.speed);
      a.last = time;
    }
    return;
  }
  const i = motion ? a.motionIndices[motion] : a.base;
  // A new play session, or returning to edit mode, must not inherit fades.
  if (a.last < 0 || time < a.last || !motion) {
    if (a.last === time && i === a.current) return;
    a.mixer.stopAllAction();
    a.mixer.clipAction(a.clips[i]).reset().play();
    a.current = i;
    a.mixer.setTime(Math.max(0, time) * a.speed);
  } else {
    if (i !== a.current) {
      const prev = a.mixer.clipAction(a.clips[a.current]),
        next = a.mixer.clipAction(a.clips[i]);
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      prev.crossFadeTo(next, 0.15, false);
      a.current = i;
    }
    a.mixer.update(Math.max(0, time - a.last) * a.speed);
  }
  a.last = time;
}
