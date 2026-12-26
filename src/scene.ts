import {checkRecipeBudget,validateRecipeSource} from "./mesh-recipe";
import {validateTerrain} from "./world-terrain";
import {validateCharacter3D} from "./character3d";
import { validateRpg } from "./rpg-config";
import { ObjectHistory, lastObjectEdit } from "./deleted-objects";
import {attachWorldAssets} from "./world-assets";
import { validate2D } from "./plane2d";
import { validateDoor } from "./components";
import { withSceneDefaults } from "./props";
import { sceneRow as schema, sceneEdits, entityId } from "./scene-contract";
import { validateTimeline } from "./timeline";
import { validateSpin } from "./spin";
import { Game } from "./simulation";
import { compile } from "./compile";
import { World, Transform } from "esengine";
import { Euler, Quaternion } from "three";
import { z } from "zod";
// Native play synchronizes transforms every frame. Large immutable components
// are validated once on load or replacement, not on unrelated transform edits.
const staticComponents = ["mesh","timeline","tilemap2d"] as const;
const dynamicRow = schema.omit({mesh:true,timeline:true,tilemap2d:true});
const base = { kind: "Cube", p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] };
const xyz = ([x, y, z]) => ({ x, y, z });
const array = ({ x, y, z }) => [x, y, z];
export class Scene {
  assets = {};
  game = null;
  get physics() {
    return this.game?.physics;
  }
  world = new World();
  registry;
  items = new Map();
  next = 1;
  private history = new ObjectHistory();
  backup = null;
  frame = 0;
  past = [];
  future = [];
  constructor(
    module,
    rows = [
      { ...base, kind: "Floor", p: [0, -0.1, 0], s: [9, 0.2, 9] },
      { ...base, p: [0, 0.75, 0], s: [1.5, 1.5, 1.5] },
      { ...base, kind: "Camera", p: [6, 5, 8], r: [-24, 37, 0] },
      { ...base, kind: "Light", p: [4, 8, 3] },
    ],
    assets = {},
  ) {
    this.assets = assets;
    const data = z
      .array(
        schema.extend({
          id: entityId.optional(),
        }),
      )
      .max(2000)
      .parse(rows)
      .map((o, i) => ({ ...o, id: o.id ?? i + 1 }));
    const byId = new Map(data.map((o) => [o.id, o]));
    if (byId.size !== data.length) throw Error("Duplicate id");
    checkRecipeBudget(byId);
    for (const o of data) this.validate(o.id, o, byId);
    this.next = Math.max(0, ...byId.keys()) + 1;
    this.registry = new module.Registry();
    this.world.connectCpp(this.registry, module, { strict: true });
    for (const row of data) this.add(row, row.id, true);
  }
  close() {
    this.world.disconnectCpp();
    this.registry.delete();
  }
  validate(id, o, items = this.items) {
    validateRecipeSource(o);
    validate2D(id, o, items);
    validateTerrain(id,o,items);
    validateCharacter3D(o);
    if((o.character3d || o.camera2d) && [...items.entries()].some(([other,r]) => other!==id && (o.character3d ? r.camera2d : r.character3d)))
      throw Error("Remove the 3D controller before enabling a side camera.");
    validateRpg(o);
    if(o.animation && o.kind!=="Model") throw Error("Animation playback requires an imported model");
    if(o.feedback && (o.parent || !["Cube","Sphere","Floor","Model"].includes(o.kind))) throw Error("Event effects need a root mesh");
    if(o.feedback?.event==="collect" && o.role!=="Pickup") throw Error("Set the Pickup role to use collection effects.");
    validateDoor(o);
    validateSpin(o);
    validateTimeline(o);
    if (
      o.trigger &&
      (o.parent ||
        o.role === "Player" ||
        !["Cube", "Sphere", "Floor", "Model"].includes(o.kind))
    )
      throw Error("A gameplay trigger needs a non-player root mesh");
    if (o.kind === "Model" && !o.mesh && this.assets[o.asset]?.type !== "Model")
      throw Error("Missing model asset");
    if (o.texture && this.assets[o.texture]?.type !== "Texture")
      throw Error("Missing texture");
    if (
      o.body &&
      o.body !== "Off" &&
      (o.parent || !["Sphere", "Floor", "Cube", "Model"].includes(o.kind))
    )
      throw Error("Physics requires a root mesh");
    if (
      o.role &&
      o.role !== "None" &&
      (o.parent || !["Cube", "Sphere", "Model"].includes(o.kind))
    )
      throw Error("Game roles need a root cube, sphere or model");
    let parent = o.parent,
      depth = 0;
    while (parent) {
      if (!items.has(parent) || parent === id || ++depth > 64)
        throw Error("Invalid parent or cycle");
      parent = items.get(parent).parent;
    }
  }
  add(row, id?: number, loading = false) {
    const allocating = id === undefined;
    id = entityId.parse(id ?? this.next);
    if (this.items.size >= 2000) throw Error("Scene full");
    const data = schema.parse(withSceneDefaults(row));
    if (!loading) {
      this.validate(id, data);
      if(data.mesh)checkRecipeBudget(this.items,id,data.mesh);
    }
    const entity = this.world.spawn(data.kind);
    this.world.insert(entity, Transform);
    this.items.set(id, { entity, kind: data.kind });
    this.set({ id, ...data }, true);
    if (allocating) this.next = id + 1;
    return id;
  }
  rows() {
    return Array.from(this.items, ([id,item])=>this.toRow(id,item));
  }
  private toRow(id,{entity,r,...meta}) {
    const t=this.world.get(entity,Transform);
    return {id,...meta,r:[...r],p:array(t.position),s:array(t.scale)};
  }
  set({ id, p, r, s, ...patch }, loading = false) {
    const meta = this.items.get(id);
    if (!meta) throw Error("Unknown entity");
    const t = this.world.get(meta.entity, Transform);
    const candidate = {
      ...meta,
      ...patch,
      kind: meta.kind,
      p: p ?? array(t.position),
      r: r ?? meta.r,
      s: s ?? array(t.scale),
    };
    const row = dynamicRow.parse(candidate);
    for(const key of staticComponents){
      if(Object.hasOwn(patch,key))row[key]=schema.shape[key].parse(patch[key]);
      else if(meta[key]!==undefined)row[key]=meta[key];
    }
    if (!loading) {
      this.validate(id, row);
      if(patch.mesh)checkRecipeBudget(this.items,id,row.mesh);
      if (row.parent !== meta.parent) {
        const proposed = new Map(this.items);
        proposed.set(id, row);
        for (const [key, value] of proposed)
          this.validate(key, value, proposed);
      }
    }
    const { x, y, z, w } = new Quaternion().setFromEuler(
      new Euler(...row.r.map((n) => (n * Math.PI) / 180), "YXZ"),
    );
    this.world.set(meta.entity, Transform, {
      ...t,
      position: xyz(row.p),
      rotation: { x, y, z, w },
      scale: xyz(row.s),
    });
    const { p: pos, s: scale, ...rest } = row;
    Object.assign(meta, rest);
  }
  restore(rows) {
    for (const { entity } of this.items.values()) this.world.despawn(entity);
    this.items.clear();
    for (const row of rows) this.add(row, row.id, true);
  }
  tick(dt) {
    if (!this.backup) return;
    this.frame++;
    this.game.step(dt);
    for(const id of this.game.rpg?.despawned??[]) {
      if(this.items.has(id))this.mutate("delete",{id});
    }
    for(const row of this.game.rows) if(!this.items.has(row.id))this.add(row,row.id,true);
    for (const { id, p, r, s } of this.game.rows) this.set({ id, p, r, s });
  }
  run(op, a = {}) {
    if (op === "stop") {
      if (this.backup) {
        if(this.game?.rpg?.version)this.restore(this.backup);
        else for (const row of this.backup) this.set(row);
      }
      this.backup = null;
      this.game?.close();
      this.game = null;
      return;
    }
    if (this.backup) throw Error("Stop playback first");
    const before = this.rows();
    if (op === "play") {
      this.frame = 0;
      this.game = new Game(structuredClone(before), compile(before));
      this.backup = before;
      return;
    }
    if (op === "undo" || op === "redo") {
      const [from, to] =
        op === "undo" ? [this.past, this.future] : [this.future, this.past];
      if (!from.length) throw Error("No changes to " + op);
      to.push(before);
      this.restore(from.pop());
      this.history.collect(before.filter(o=>!this.items.has(o.id)),this.items);
      return;
    }
    const oldAssets=this.assets;
    try {
      if(op==="create")this.assets=attachWorldAssets(oldAssets,[{...a,op}]);
      const id=this.mutate(op,a); this.record(before);return id;
    } catch(e){this.assets=oldAssets;throw e;}
  }
  historyPlan(prompt: string) {
    const plan=this.history.plan(prompt,()=>this.rows(),this.past,this.assets);
    if(plan?.restoreId!==undefined){
      const row=plan.restoreMode==="edit"?this.checkPreviousEdit(plan.restoreId):this.checkRestore(plan.restoreId);
      // Local historical scripts are never model-generated, but reintroducing
      // or changing one still requires review, just like a regular script edit.
      const current=this.items.get(plan.restoreId)?.script ?? "";
      return {...plan,requireReview:(row.script??"")!==current};
    }
    return plan;
  }
  // Existing integrations used this method for object recovery.
  deletedPlan(prompt: string) { return this.historyPlan(prompt); }
  private checkPreviousEdit(id:number) {
    if(this.backup)throw Error("Stop playback first");
    const item=this.items.get(id);
    if(!item)throw Error("Unknown entity");
    const prior=lastObjectEdit(this.toRow(id,item),this.past);
    if(!prior)throw Error("Previous object edit is no longer available.");
    // A previous parent may now be missing or cause a cycle, an asset may no
    // longer exist, and singleton components can conflict with other objects.
    const proposed=new Map(this.items);
    proposed.set(id,prior);
    if(prior.mesh)checkRecipeBudget(proposed);
    for(const [key,value] of proposed)this.validate(key,value,proposed);
    return prior;
  }
  restorePreviousEdit(id:number){
    const row=this.checkPreviousEdit(id),before=this.rows(),item=this.items.get(id);
    try{
      // Keep native entity & object order. Remove properties introduced by the
      // reverted edit rather than accidentally merging them into the snapshot.
      for(const key of Object.keys(item))if(key!=="entity" && !(key in row))delete item[key];
      this.set(row,true);
      this.record(before);
    }catch(error){this.restore(before);throw error;}
  }
  private checkRestore(id: number) {
    if (this.backup) throw Error("Stop playback first");
    if (this.items.has(id)) throw Error("Object already exists.");
    if (this.items.size>=2000) throw Error("Scene full");
    const row=this.history.get(id); this.validate(id,row);
    if(row.mesh)checkRecipeBudget(this.items,id,row.mesh);
    return row;
  }
  restoreDeleted(id: number) {
    const row=this.checkRestore(id), before=this.rows(), next=this.next;
    // add validates asset, parent, component constraints & capacity before mutating.
    try {
      this.add(row,id); this.next=Math.max(this.next,id+1); this.record(before);
    } catch (e) {
      if(this.items.has(id))this.restore(before);
      this.next=next; throw e;
    }
  }
  record(before, removed = before.filter(o=>!this.items.has(o.id))) {
    this.history.collect(removed,this.items);
    this.past.push(before);
    if (this.past.length > 40) this.past.shift();
    this.future = [];
  }
  batch(actions, replace = false) {
    if (this.backup) throw Error("Stop playback first");
    const before = this.rows(),
      next = this.next, oldAssets=this.assets;
    let i = 0;
    try {
      this.assets=attachWorldAssets(oldAssets,actions);
      const removed = replace ? [...before] : [];
      if (replace) this.restore([]);
      const results = actions.map(({ op, ...a }) => {
        i++;
        if(op==="delete" && this.items.has(a.id)){const item=this.items.get(a.id);removed.push(this.toRow(a.id,item));}
        const id = this.mutate(op, a);
        return { op, id: id ?? a.id };
      });
      this.record(before,removed);
      return results;
    } catch (e) {
      this.assets=oldAssets;
      this.restore(before);
      this.next = next;
      throw Error("Action " + i + ": " + e.message);
    }
  }
  private mutate(op, a) {
    let id;
    if (op === "create") id = this.add({ ...base, p: [0, 0.5, 0], ...sceneEdits.inputs.create.parse(a) });
    else if (op === "set") this.set(sceneEdits.inputs.set.parse(a));
    else if (op === "delete") {
      a = sceneEdits.inputs.delete.parse(a);
      if (!this.items.has(a.id)) throw Error("Unknown entity");
      this.world.despawn(this.items.get(a.id).entity);
      this.items.delete(a.id);
      for (const item of this.items.values())
        if (item.parent === a.id) item.parent = null;
    } else throw Error("Unknown operation");
    return id;
  }
}
