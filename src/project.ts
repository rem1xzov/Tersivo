import {dependencies} from "./dependencies";
import {binding, copyObjects, insertTrees, intact, publish} from "./instances";
import { entityId, sceneVec3 } from "./scene-contract";
import { migrateLegacySpin } from "./spin";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Scene } from "./scene";
import { gameUILayout, GameUiSession, type UiCommand } from "./game-ui";
import { library } from "./assets";

const name = z.string().trim().min(1).max(64),
  key = z.string().regex(/^[A-Za-z0-9_-]{1,48}$/);
const rows = z.array(z.unknown()).max(2000);
const level = z.object({
  id: key,
  name,
  objects: rows,
  next: key.nullable().default(null),
  music: z.string().uuid().nullable().default(null),
});
const prefab = z.object({
  id: key,
  name,
  objects: z.array(z.unknown()).min(1).max(64),
  instances: z.array(z.object({level:key,ids:z.array(entityId).min(1).max(64)}).strict()).max(10000).optional(),
});
const documentV3 = z.object({
  version: z.literal(3),
  gameplayVersion: z.literal(1).optional(),
  id: z.string().uuid(),
  title: name,
  menu: z.boolean(),
  ui: gameUILayout.default([]),
  start: key,
  current: key,
  levels: z.array(level).min(1).max(24),
  prefabs: z.array(prefab).max(64).default([]),
  assets: z.unknown().optional(),
});
function unique(list: any[]) {
  if (new Set(list.map((x) => x.id)).size !== list.length)
    throw Error("Duplicate project ID");
}
function libraryBudget(lib: any) {
  if (
    Object.keys(lib).length > 1024 ||
    Object.values(lib).reduce((n: number, a: any) => n + a.data.length, 0) >
      140000000
  )
    throw Error("Project asset limit reached");
}
function objectTree(all: any[], rootId: number) {
  const root = all.find((o) => o.id === rootId);
  if (!root) throw Error("Select an object");
  const out: any[] = [],
    todo = [root];
  while (todo.length) {
    const o = todo.shift()!;
    out.push(structuredClone(o));
    if (out.length > 64) throw Error("A prefab holds at most 64 objects");
    todo.push(...all.filter((x) => x.parent === o.id));
  }
  out[0].parent = null;
  return out;
}
function validatePrefab(core: any, p: any, assets: any) {
  const scene = new Scene(core, p.objects, assets);
  try {
    const all = scene.rows(),
      root = all.find((o) => !o.parent);
    if (!root) throw Error("A prefab needs one root");
    const tree = objectTree(all, root.id);
    if (tree.length !== all.length) throw Error("A prefab needs one root");
    return { ...p, objects: tree };
  } finally {
    scene.close();
  }
}
/** Holds all editable levels, but only one native Scene in edit mode. An editor
 * preview uses disposable Scene instances and never writes play state to disk. */
export class Project {
  scene: any;
  private preview: any = null;
  private previewLevel = "";
  private gameUI = new GameUiSession();
  doc: any;
  get active() {
    return this.preview || this.scene;
  }
  constructor(
    private core: any,
    input?: any,
    private make2d?: () => any,
  ) {
    if (input && ![1, 2, 3, undefined].includes(input.version))
      throw Error("Unsupported project version");
    const assets = library.parse(input?.assets ?? {});
    libraryBudget(assets);
    if (input?.version === 3) {
      const d = documentV3.parse(input);
      unique(d.levels);
      unique(d.prefabs);
      if (d.levels.reduce((n, x) => n + x.objects.length, 0) > 10000)
        throw Error("Project object limit reached");
      const ids = new Set(d.levels.map((l) => l.id));
      if (
        !ids.has(d.start) ||
        !ids.has(d.current) ||
        d.levels.some(
          (l) =>
            l.next && !ids.has(l.next),
        )
      )
        throw Error("Invalid project link");
      dependencies({...d,assets});
      if (d.gameplayVersion === undefined) {
        for (const l of d.levels) l.objects = migrateLegacySpin(l.objects);
        for (const p of d.prefabs) p.objects = migrateLegacySpin(p.objects);
        d.gameplayVersion = 1;
      }
      d.prefabs = d.prefabs.map((p) => validatePrefab(core, p, assets));
      for (const l of d.levels) {
        const s = new Scene(core, l.objects, assets);
        try {
          l.objects = s.rows();
        } finally {
          s.close();
        }
      }
      const indexed = new Map(d.levels.map(l=>[l.id,new Map(l.objects.map((o:any)=>[o.id,o]))]));
      for(const prefab of d.prefabs) {
        const roots=new Set<string>();
        for(const link of prefab.instances ?? []) {
          const rows=indexed.get(link.level), key=link.level+":"+link.ids[0];
          if(!rows || roots.has(key) || !intact(prefab,link,rows)) throw Error("Invalid prefab binding.");
          roots.add(key);
        }
      }
      this.doc = { ...d, assets };
      this.scene = this.build(d.current);
    } else {
      if (input && !Array.isArray(input.objects)) throw Error("Invalid scene");
      this.scene = new Scene(core, input ? migrateLegacySpin(input.objects) : undefined, assets);
      this.doc = {
        version: 3,
        gameplayVersion: 1,
        id: randomUUID(),
        title: "Tersivo Game",
        menu: false,
        ui: [],
        current: "level-1",
        start: "level-1",
        levels: [
          {
            id: "level-1",
            name: "Level 1",
            next: null,
            music: null,
            objects: this.scene.rows(),
          },
        ],
        prefabs: [],
        assets,
      };
    }
  }
  /** Isolated, validated project for reviewed multi-level work. No shared mutable scenes. */
  fork() {
    const fork=new Project(this.core, this.serialize(), this.make2d);
    fork.scene.next=this.scene.next;
    return fork;
  }
  // Preserve the in-memory binding through scene Undo, but don't persist
  // removed members or let a later level reload reuse their numeric IDs.
  private livePrefabs() {
    const level=this.doc.current;
    const rows=new Map<number,any>(this.find(level).objects.map(o=>[o.id,o]));
    return this.doc.prefabs.map(p=>!p.instances ? p : {...p,
      instances:p.instances.filter(l=>l.level!==level || intact(p,l,rows))});
  }
  updatePrefab(id:string, root:number) {
    const doc=structuredClone(this.serialize());
    const prefab=doc.prefabs.find(p=>p.id===id);
    if(!prefab)throw Error("Unknown prefab");
    const result=publish(doc,prefab,root);
    const validated=new Project(this.core,doc,this.make2d);
    validated.scene.next=this.scene.next;
    this.scene.close();
    this.scene=validated.scene;
    this.doc=validated.doc;
    return result;
  }
  close() {
    this.stop();
    this.scene.close();
  }
  private find(id: any) {
    const l = this.doc.levels.find((x) => x.id === id);
    if (!l) throw Error("Unknown level");
    return l;
  }
  private build(id: string) {
    return new Scene(this.core, this.find(id).objects, this.doc.assets);
  }
  sync() {
    this.find(this.doc.current).objects = this.scene.rows();
    this.doc.assets = this.scene.assets;
  }
  serialize() {
    this.sync();
    if (this.doc.levels.reduce((n, l) => n + l.objects.length, 0) > 10000)
      throw Error("Project object limit reached");
    libraryBudget(this.doc.assets);
    return {...this.doc,prefabs:this.livePrefabs()};
  }
  info() {
    return {
      id: this.doc.id,
      current: this.doc.current,
      preview: this.previewLevel || null,
      start: this.doc.start,
      title: this.doc.title,
      menu: this.doc.menu,
      ui: this.doc.ui,
      uiMenu: this.gameUI.menu,
      levels: this.doc.levels.map(({ id, name, next, music }) => ({
        id,
        name,
        next,
        music,
      })),
      prefabs: this.doc.prefabs.map(({ id, name, objects, instances }) => ({
        id,
        name,
        count: objects.length,
        ...(instances?.length ? {linked:instances.length,roots:instances.filter(l=>l.level===this.doc.current && l.ids.every(id=>this.scene.items.has(id))).map(l=>l.ids[0])} : {}),
      })),
    };
  }
  private select(id: string) {
    this.doc.prefabs=this.livePrefabs();
    const next = this.build(id);
    this.scene.close();
    this.scene = next;
    this.doc.current = id;
  }
  edit(a: any) {
    if (this.preview || this.scene.backup) throw Error("Stop playback first");
    this.sync();
    switch (a?.op) {
      case "addScene": {
        const title = name.parse(a.name);
        if (this.doc.levels.length >= 24)
          throw Error("At most 24 levels per project");
        if (a.mode && !["2d", "3d"].includes(a.mode))
          throw Error("Invalid scene mode");
        const template = a.mode === "2d" ? this.make2d?.() : undefined;
        if (a.mode === "2d" && !template)
          throw Error("2D template unavailable");
        for (const [id, asset] of Object.entries(template?.assets || {})) {
          const old = this.doc.assets[id];
          if (
            old &&
            (old.data !== (asset as any).data ||
              old.type !== (asset as any).type)
          )
            throw Error("Asset ID conflict");
        }
        const assets = template
          ? library.parse({ ...this.doc.assets, ...template.assets })
          : this.doc.assets;
        libraryBudget(assets);
        const s = new Scene(this.core, template?.objects, assets);
        if (
          this.doc.levels.reduce((n, l) => n + l.objects.length, 0) +
            s.items.size >
          10000
        ) {
          s.close();
          throw Error("Project object limit reached");
        }
        const id = randomUUID();
        this.doc.prefabs=this.livePrefabs();
        this.doc.levels.push({
          id,
          name: title,
          next: null,
          music: null,
          objects: s.rows(),
        });
        this.scene.close();
        this.scene = s;
        this.doc.current = id;
        this.doc.assets = assets;
        return { id };
      }
      case "switchScene":
        this.find(a.id);
        if (this.doc.current !== a.id) this.select(a.id);
        break;
      case "renameScene":
        this.find(a.id).name = name.parse(a.name);
        break;
      case "startScene":
        this.doc.start = this.find(a.id).id;
        break;
      case "linkWin":
        this.find(a.id).next = a.to === null ? null : this.find(a.to).id;
        break;
      case "setGameUI": {
        if ((a.projectId !== undefined && a.projectId !== this.doc.id) ||
            (a.base !== undefined && JSON.stringify(gameUILayout.parse(a.base)) !== JSON.stringify(this.doc.ui)))
          throw Error("Layout changed. Reopen the editor.");
        this.doc.ui = gameUILayout.parse(a.widgets);
        break;
      }
      case "menu": {
        const title =
            a.title === undefined ? this.doc.title : name.parse(a.title),
          enabled = z.boolean().parse(a.enabled);
        this.doc.title = title;
        this.doc.menu = enabled;
        break;
      }
      case "music": {
        if (a.asset !== null && this.scene.assets[a.asset]?.type !== "Audio")
          throw Error("Select an imported WAV");
        this.find(a.id).music = a.asset;
        break;
      }
      case "prefabSave": {
        if (this.doc.prefabs.length >= 64)
          throw Error("At most 64 prefabs per project");
        const objects = objectTree(this.scene.rows(), a.entityId),
          id = randomUUID();
        const prefab={ id, name: name.parse(a.name), objects };
        if(a.linked)binding(prefab,this.doc.current,objects.map(o=>o.id));
        this.doc.prefabs.push(prefab);
        return { id };
      }
      case "prefabPlace": {
        const p = this.doc.prefabs.find((x) => x.id === a.id);
        if (!p) throw Error("Unknown prefab");
        const at =
          a.at === undefined
            ? undefined
            : sceneVec3.parse(a.at);
        const map=insertTrees(this.scene,p.objects,[0,0,0],at,!!a.linked);
        if(a.linked)binding(p,this.doc.current,[...map.values()]);
        return {id:map.get(p.objects[0].id)};
      }
      case "copyObjects":
        return copyObjects(this,a.ids,a.offset);
      case "updatePrefab":
        return this.updatePrefab(a.prefab,a.entityId);
      default:
        throw Error("Unknown project operation");
    }
    return {};
  }
  play() {
    if (this.preview) throw Error("Stop playback first");
    this.sync();
    this.previewLevel = this.doc.current;
    const s = this.build(this.previewLevel);
    try {
      s.run("play");
      s.game.setUiTimelines(this.doc.ui||[]);
      this.preview = s;
    } catch (e) {
      this.previewLevel = "";
      s.close();
      throw e;
    }
  }
  gameUiInput(action: UiCommand) {
    return !!this.preview?.game && this.gameUI.dispatch(this.doc.ui, action, this.preview.game);
  }
  stop() {
    this.gameUI.reset();
    if (this.preview) {
      this.preview.run("stop");
      this.preview.close();
      this.preview = null;
    }
    this.previewLevel = "";
  }
  tick(dt: number) {
    if (!this.preview || this.gameUI.menu) return false;
    this.gameUI.step(this.preview.game, () => this.preview.tick(dt));
    const next = this.find(this.previewLevel).next;
    if (this.preview.game?.result !== "You win" || !next) return false;
    const s = this.build(next);
    try {
      s.run("play");
      s.game.setUiTimelines(this.doc.ui||[]);
    } catch (e) {
      s.close();
      throw e;
    }
    this.preview.run("stop");
    this.preview.close();
    this.preview = s;
    this.gameUI.reset();
    this.previewLevel = next;
    return true;
  }
}
