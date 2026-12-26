import { visibleInHierarchy } from "./world-transform";
import {CharacterMotor} from "./character3d";
import { RpgRun } from "./rpg";
import {ScriptScope,scriptPrelude} from "./script-api";
import variant from "@jitl/quickjs-singlefile-cjs-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import { Physics } from "./physics";
import { GameplayRules, contactRules, finishRule } from "./gameplay-rules";
import { stepSpin } from "./spin";
import { Triggers } from "./triggers";
const scriptError=(id:number,message:unknown)=>Object.assign(new Error("Script #"+id+": "+String(message).slice(0,200)),{scriptId:id});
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
  character: CharacterMotor | null = null;
  triggers: Triggers;
  private rules: GameplayRules;
  rpg: RpgRun | null = null;
  vm;
  private scripts:ScriptScope|null=null;
  private scriptIds=new Set<number>();
  private frameSetup;
  deadline = 0;
  constructor(
    public rows,
    code,
    deterministic = false,
    observeEvent?: (type:string) => void,
  ) {
    this.planar = rows.some((o) => o.kind === "Camera" && o.camera2d);
    this.total = rows.filter((o) => o.role === "Pickup").length;
    this.player = rows.find((o) => o.role === "Player");
    if (rows.filter((o) => o.role === "Player").length > 1)
      throw Error("Choose one player");
    this.rules = new GameplayRules(rows,this,observeEvent);
    this.triggers = new Triggers(rows,this.rules);
    if (rows.some(o=>o.rpg)||code.length) this.rpg=new RpgRun(this,this.rules);
    this.physics = new Physics(rows, this.planar, deterministic);
    if (this.player) {
      const b = this.physics.bodies.get(this.player.id);
      if (!b) throw Error("Player needs a root mesh");
      if(!this.planar && this.player.character3d)this.character=new CharacterMotor(this.player);
      b.material.friction = 0;
      b.fixedRotation = true;
      b.updateMassProperties();
      b.allowSleep = false;
    }
    if (code.length) {
      this.scriptIds=new Set(code.map(entry=>entry.id));
      this.scripts=new ScriptScope(this);
      this.vm = engine.newContext();
      this.vm.runtime.setMemoryLimit(12 * 1024 * 1024);
      this.vm.runtime.setMaxStackSize(256 * 1024);
      try {
        // User code runs only inside QuickJS. Data-in / checked JSON-out, no host
        // callbacks, heap references, network, imports, or filesystem handles.
        this.evaluate(scriptPrelude);
        const setup=this.vm.evalCode("scriptFrame.begin");if(setup.error){setup.error.dispose();throw Error("Script initialization failed");}this.frameSetup=setup.value;
        // Only the fixed engine prelude runs before this point. A cold WASM
        // start must not consume a project script's execution window.
        this.vm.runtime.setInterruptHandler(() => Date.now() > this.deadline);
        for (const entry of code)
          this.evaluate(
            "function update" + entry.id +
            "(self,dt,time,keys,game){\n"+entry.compiled+"\n}",
            entry.id
          );
      } catch (e) {
        this.close();
        throw e;
      }
    }
  }
  evaluate(src, id?: number) {
    this.deadline = Date.now() + 25;
    const res = this.vm.evalCode(src);
    if (res.error) {
      const message = this.vm.dump(res.error)?.message;
      res.error.dispose();
      throw id?scriptError(id,message||"execution interrupted"):Error("Script: "+String(message||"execution interrupted").slice(0,200));
    }
    const value = this.vm.dump(res.value);
    res.value.dispose();
    return value;
  }
  close() {
    this.frameSetup?.dispose();this.frameSetup=null;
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
      ...(this.character ? {character:this.character.status()}:{}),
      time: this.time,
      ...(this.rpg?{rpg:this.rpg.status()}:{}),
    };
  }
  step(dt) {
    if (this.result) return;
    this.time += dt;
    const player = this.player;
    if (player) {
      const b = this.physics.bodies.get(player.id),
        key = (k) => Number(this.keys.has(k));
      const ground=this.physics.world.contacts.some(c=>(c.bi===b && c.ni.y<-.55)||(c.bj===b && c.ni.y>.55));
      if(this.character) this.character.move(b,this.keys,dt,ground);
      else {
        const x = key("KeyD") - key("KeyA"),
          z = this.planar ? 0 : key("KeyS") - key("KeyW"),
          speed = (player.speed || 4) / Math.max(1, Math.hypot(x, z));
        b.velocity.x = x * speed;
        b.velocity.z = z * speed;
        if (key("Space") && ground) {
          b.velocity.y = 5;
          this.keys.delete("Space");
        }
      }
    }
    const index = new Map<number, any>(this.rows.map((o) => [o.id, o]));
    this.physics.step(dt, (row) => Object.assign(index.get(row.id), row));
    const start = Date.now();
    this.rpg?.begin();
    if(this.scripts){
      const data=this.vm.newString(JSON.stringify(this.scripts.begin()));
      this.deadline=Date.now()+25;
      let res;
      try{res=this.vm.callFunction(this.frameSetup,this.vm.undefined,data);}finally{data.dispose();}
      if(res.error){const message=this.vm.dump(res.error)?.message;res.error.dispose();throw Error("Script frame snapshot: "+String(message||"execution interrupted").slice(0,200));}
      res.value.dispose();
    }
    // Spawned items become tickable on the following frame; removals never
    // cause an adjacent script to skip its update.
    for (const o of this.vm ? this.rows.slice() : this.rows) {
      if (this.rpg?.removed.has(o.id)) continue;
      if (this.hidden.size && !visibleInHierarchy(o,index,this.hidden)) continue;
      if (this.scriptIds.has(o.id)) {
        if (Date.now() - start > 100)
          throw scriptError(o.id,"Script frame budget exceeded");
        try {
          const raw = this.evaluate(
            "scriptFrame.run(update" + o.id + "," +
            JSON.stringify({id:o.id, p:o.p, r:o.r, s:o.s}) + "," +
            dt + "," + this.time + "," + JSON.stringify([...this.keys]) + "," +
            JSON.stringify(this.rpg!.scriptData()) + "," + JSON.stringify(this.scripts!.input(o.id)) + ")", o.id
          );
          if (typeof raw!=="string"||raw.length>8192)throw Error("Script output limit exceeded");
          const packet=JSON.parse(raw);
          if (!Array.isArray(packet)||packet.length!==5 ||
            !packet.slice(0,3).every(v=>Array.isArray(v)&&v.length===3&&
              v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e6)))
            throw Error("Invalid script transform");
          this.scripts!.apply(o.id,packet[3],packet[4],cmd=>this.rpg!.commandBatch(cmd,o.id));
          [o.p,o.r,o.s]=packet;
        } catch(e) {
          if(e?.scriptId===o.id)throw e;
          throw scriptError(o.id,e?.message??e);
        }
      } else if (o.spin) stepSpin(o,dt,this.planar);
      const roleRule = o.role === "Pickup" ? contactRules.Pickup : o.role === "Hazard" ? contactRules.Hazard : undefined;
      if (player && roleRule) {
        const d = Math.hypot(...o.p.map((n, i) => n - player.p[i]));
        if (
          d <=
          (Math.max(...o.s.map(Math.abs)) +
            Math.max(...player.s.map(Math.abs))) *
            0.5
        ) {
          this.rules.dispatch("contact",o.id,roleRule);
        }
      }
    }
    this.rpg?.step(dt);
    const triggerOutcome = this.triggers.step(player, dt);
    this.triggers.resources.open(this.triggers.flags, (id) => {
      this.hidden.add(id);
      this.physics.remove(id);
    });
    // Loss (including the existing fall/hazard rules) wins any same-tick tie.
    if (player?.p[1] < -6 || triggerOutcome === "lose") this.rules.dispatch("end",player?.id ?? 0,finishRule("lose"));
    else if (this.total && this.score === this.total) this.rules.dispatch("end",player?.id ?? 0,finishRule("win"));
  }
}
export function hud(status, translate = (text: string) => text) {
  return [
    status.player
      ? translate(
          status.planar ? "A/D · Space to jump" : status.character ? "WASD · Shift to run · Drag or arrows to look · V to switch view" : "WASD · Space to jump",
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
