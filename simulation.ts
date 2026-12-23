import variant from "@jitl/quickjs-singlefile-cjs-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import { Physics } from "./physics";
import { Triggers } from "./triggers";
let engine;
export async function initialize() {
  engine = await newQuickJSWASMModuleFromVariant(variant);
}
export class Game {
  keys = new Set<string>();
  score = 0;
  hidden = new Set<number>();
  result = "";
  time = 0;
  physics;
  total;
  player;
  planar: boolean;
  triggers: Triggers;
  vm;
  deadline = 0;
  constructor(
    public rows,
    code,
  ) {
    this.planar = rows.some((o) => o.kind === "Camera" && o.camera2d);
    this.total = rows.filter((o) => o.role === "Pickup").length;
    this.player = rows.find((o) => o.role === "Player");
    if (rows.filter((o) => o.role === "Player").length > 1)
      throw Error("Choose one player");
    this.triggers = new Triggers(rows);
    this.physics = new Physics(
      rows.map((o) =>
        o.role === "Player"
          ? { ...o, body: "Dynamic" }
          : ["Pickup", "Hazard"].includes(o.role)
            ? { ...o, body: "Off" }
            : o,
      ),
      this.planar,
    );
    if (this.player) {
      const b = this.physics.bodies.get(this.player.id);
      if (!b) throw Error("Player needs a root mesh");
      b.material.friction = 0;
      b.fixedRotation = true;
      b.updateMassProperties();
      b.allowSleep = false;
    }
    if (code.length) {
      this.vm = engine.newContext();
      this.vm.runtime.setMemoryLimit(12 * 1024 * 1024);
      this.vm.runtime.setMaxStackSize(256 * 1024);
      this.vm.runtime.setInterruptHandler(() => Date.now() > this.deadline);
      try {
        for (const entry of code)
          this.evaluate(
            "function update" +
              entry.id +
              "(self,dt,time,keys){" +
              entry.compiled +
              "\n;return JSON.stringify([self.p,self.r,self.s])}",
          );
      } catch (e) {
        this.close();
        throw e;
      }
    }
  }
  evaluate(src) {
    this.deadline = Date.now() + 25;
    const res = this.vm.evalCode(src);
    if (res.error) {
      const message = this.vm.dump(res.error)?.message;
      res.error.dispose();
      throw Error("Script: " + (message || "execution interrupted"));
    }
    const value = this.vm.dump(res.value);
    res.value.dispose();
    return value;
  }
  close() {
    this.vm?.dispose();
    this.vm = null;
  }
  status() {
    return {
      score: this.score,
      total: this.total,
      result: this.result,
      flags: [...this.triggers.flags],
      ...this.triggers.resources.status(),
      objective: this.triggers.objective,
      hidden: [...this.hidden],
      player: this.player?.id,
      planar: this.planar,
      time: this.time,
    };
  }
  step(dt) {
    if (this.result) return;
    this.time += dt;
    const player = this.player;
    if (player) {
      const b = this.physics.bodies.get(player.id),
        key = (k) => Number(this.keys.has(k));
      const x = key("KeyD") - key("KeyA"),
        z = this.planar ? 0 : key("KeyS") - key("KeyW"),
        speed = (player.speed || 4) / Math.max(1, Math.hypot(x, z));
      b.velocity.x = x * speed;
      b.velocity.z = z * speed;
      if (
        key("Space") &&
        this.physics.world.contacts.some(
          (c) =>
            (c.bi === b && c.ni.y < -0.55) || (c.bj === b && c.ni.y > 0.55),
        )
      ) {
        b.velocity.y = 5;
        this.keys.delete("Space");
      }
    }
    const index = new Map(this.rows.map((o) => [o.id, o]));
    this.physics.step(dt, (row) => Object.assign(index.get(row.id), row));
    const start = Date.now();
    for (const o of this.rows) {
      if (this.hidden.has(o.id)) continue;
      if (o.script) {
        if (Date.now() - start > 100)
          throw Error("Script frame budget exceeded");
        const raw = this.evaluate(
          "update" +
            o.id +
            "(" +
            JSON.stringify({ p: o.p, r: o.r, s: o.s }) +
            "," +
            dt +
            "," +
            this.time +
            "," +
            JSON.stringify([...this.keys]) +
            ")",
        );
        const vectors = JSON.parse(raw);
        if (
          !Array.isArray(vectors) ||
          vectors.length !== 3 ||
          !vectors.every(
            (v) =>
              Array.isArray(v) &&
              v.length === 3 &&
              v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6),
          )
        )
          throw Error("Invalid script transform");
        [o.p, o.r, o.s] = vectors;
      } else if (
        !this.planar &&
        o.kind === "Cube" &&
        o.body === "Off" &&
        o !== player
      )
        o.r[1] = (o.r[1] + dt * 45) % 360;
      if (player && ["Pickup", "Hazard"].includes(o.role)) {
        const d = Math.hypot(...o.p.map((n, i) => n - player.p[i]));
        if (
          d <=
          (Math.max(...o.s.map(Math.abs)) +
            Math.max(...player.s.map(Math.abs))) *
            0.5
        ) {
          if (o.role === "Hazard") this.result = "Game over";
          else {
            this.hidden.add(o.id);
            this.score++;
          }
        }
      }
    }
    const triggerOutcome = this.triggers.step(player, dt);
    this.triggers.resources.open(this.triggers.flags, (id) => {
      this.hidden.add(id);
      this.physics.remove(id);
    });
    // Loss (including the existing fall/hazard rules) wins any same-tick tie.
    if (player?.p[1] < -6 || triggerOutcome === "lose")
      this.result = "Game over";
    if (!this.result && triggerOutcome === "win") this.result = "You win";
    if (!this.result && this.total && this.score === this.total)
      this.result = "You win";
  }
}
export function hud(status, translate = (text: string) => text) {
  return [
    status.player
      ? translate(
          status.planar ? "A/D · Space to jump" : "WASD · Space to jump",
        )
      : "",
    status.total ? status.score + " / " + status.total : "",
    ...(status.readouts || []),
    status.objective,
    translate(status.result || ""),
  ]
    .filter(Boolean)
    .join("     ");
}
