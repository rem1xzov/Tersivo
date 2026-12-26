import {buildPartGeometry} from "./mesh-geometry";
import {setPartTransform} from "./mesh-recipe";
import {makeTerrain} from "./terrain-render";
import {locomotionIndices,moveClip} from "./character-animation";
import { makeCamera2D, makeSprite2D, makeTiles2D } from "./render2d";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
const cache = new Map();
const manager = new T.LoadingManager();
manager.setURLModifier((url) => {
  if (
    !/^data:(image\/(png|jpeg|webp)|application\/(octet-stream|gltf-buffer));base64,/i.test(
      url,
    ) &&
    !url.startsWith("blob:")
  )
    throw Error("Only embedded GLTF resources are allowed");
  return url;
});
export function tint(o) {
  return (
    o.color ||
    { Sphere: "#67c7b1", Floor: "#758294", Cube: "#ef824c", Light: "#fff0da" }[
      o.kind
    ] ||
    "#ffffff"
  );
}
function resource(id, texture = false) {
  if (!cache.has(id))
    cache.set(
      id,
      (async () => {
        const data = await call("asset", id);
        if (!data) throw Error("Missing asset");
        if (texture) {
          const map = await new T.TextureLoader().loadAsync(data);
          map.colorSpace = T.SRGBColorSpace;
          return map;
        }
        const raw = Uint8Array.from(
          atob(data.slice(data.indexOf(",") + 1)),
          (c) => c.charCodeAt(0),
        );
        const result = await new GLTFLoader(manager).parseAsync(raw.buffer, "");
        result.scene.animations = result.animations;
        return result.scene;
      })(),
    );
  return cache.get(id);
}
export function pruneResources(assets) {
  const keep = new Set(assets.map((a) => a.id));
  for (const [id, p] of cache)
    if (!keep.has(id)) {
      cache.delete(id);
      p.then((obj) => {
        obj.dispose?.();
        obj.traverse?.((m) => {
          m.geometry?.dispose();
          for (const mat of [m.material].flat())
            if (mat) {
              for (const x of Object.values(mat)) if (x?.isTexture) x.dispose();
              mat.dispose();
            }
        });
      }).catch(() => {});
    }
}
// Detach entity children first: their geometry/materials belong to their own
// cache entry. Imported geometry belongs to the source asset, not the instance.
export function disposeNode(n) {
  n.removeFromParent();
  for (const child of [...n.children])
    if (child.userData.editorId) n.remove(child);
  n.userData.expired = true;
  const animation=n.userData.animation;
  if (animation) {
    animation.mixer.stopAllAction();
    animation.mixer.uncacheRoot(animation.root);
    delete n.userData.animation;
  }
  n.shadow?.dispose();
  n.userData.ownedSpriteTexture?.dispose();
  const skeletons=new Set();
  n.traverse((m) => {
    // SkeletonUtils supplies an independent skeleton for each placed instance.
    if(n.userData.imported && m.isSkinnedMesh && !skeletons.has(m.skeleton)){skeletons.add(m.skeleton);m.skeleton.dispose();}
    if (m.isMesh) {
      if (!n.userData.imported) m.geometry.dispose();
      for (const mat of [m.material].flat()) mat.dispose();
    }
  });
}
export function dispose(nodes, assets) {
  for (const n of nodes.values()) disposeNode(n);
  nodes.clear();
  pruneResources(assets);
}
function style(m, o, model, changed) {
  m.castShadow = m.receiveShadow = true;
  function material(source) {
    const mat = source.clone();
    if (!model || o.color) mat.color.set(tint(o));
    mat.metalness = o.metalness ?? source.metalness;
    mat.roughness = o.roughness ?? source.roughness;
    if (o.texture)
      resource(o.texture, true)
        .then((map) => {
          mat.map = map;
          mat.needsUpdate = true;
          changed();
        })
        .catch((e) => call("report", String(e)));
    return mat;
  }
  const original = m.material;
  m.material = Array.isArray(original)
    ? original.map(material)
    : material(original);
  if (!model) original.dispose();
}
export function makeNode(o, changed = () => {}) {
  if(o.terrain)return makeTerrain(o.terrain);
  if (o.camera2d) return makeCamera2D(o.camera2d.height);
  if (o.tilemap2d) return makeTiles2D(o);
  if (o.sprite2d) return makeSprite2D(o, resource, changed);
  if (o.kind === "Light") {
    const C = {
      Point: T.PointLight,
      Ambient: T.AmbientLight,
      Directional: T.DirectionalLight,
    }[o.light];
    const n = new C(tint(o), o.intensity);
    if (n.isDirectionalLight) {
      n.castShadow = true;
      n.shadow.mapSize.set(2048, 2048);
      n.shadow.normalBias = 0.018;
    }
    return n;
  }
  if (o.kind === "Camera") return new T.PerspectiveCamera(45, 1, 0.05, 500);
  if (o.kind === "Group") return new T.Group();
  if (o.mesh) {
    const group = new T.Group();
    for (const part of o.mesh.parts) {
      const mesh = new T.Mesh(buildPartGeometry(part), new T.MeshStandardMaterial({roughness:0.65}));
      // Row-wide appearance overrides are intentional; unset values retain each part's finish.
      style(mesh, {...o, color:o.color ?? part.color ?? "#ffffff",
        roughness:o.roughness ?? part.roughness, metalness:o.metalness ?? part.metalness}, false, changed);
      setPartTransform(mesh, part);
      group.add(mesh);
    }
    return group;
  }
  if (o.kind === "Model") {
    const n = new T.Group();
    n.userData.imported = true;
    resource(o.asset)
      .then((source) => {
        if (n.userData.expired) return;
        const obj = clone(source);
        obj.traverse((m) => {
          if (m.isMesh) style(m, o, true, changed);
        });
        n.userData.clipNames = source.animations.slice(0,256).map((clip,i)=>clip.name || "Clip "+(i+1));
        const cfg=o.animation, clip=source.animations[cfg?.clip ?? 0];
        if (clip && cfg?.clip !== -1) {
          const mixer=new T.AnimationMixer(obj);
          mixer.clipAction(clip).play();
          const base=source.animations.indexOf(clip);
          n.userData.animation={mixer,root:obj,speed:cfg?.speed ?? 1,last:-1,base,current:base,clips:source.animations,
            motionIndices:o.character3d?locomotionIndices(source.animations,o.character3d.clips,base):null};
        }
        n.add(obj);
        n.userData.loaded = true;
        changed();
      })
      .catch((e) => {
        if (!n.userData.expired) call("report", "Model " + o.id + ": " + e);
      });
    return n;
  }
  const n = new T.Mesh(
    o.kind === "Sphere"
      ? new T.SphereGeometry(0.5, 48, 32)
      : new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.65 }),
  );
  style(n, o, false, changed);
  return n;
}

// Play-time, not wall-clock: editor stop, restart and export all sample the same pose.
export function stepModel(node, time:number, motion?: "idle"|"walk"|"run"|"jump") {
  const a=node.userData.animation;
  if(a) moveClip(a,time,motion);
}
