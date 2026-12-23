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
  n.shadow?.dispose();
  n.userData.ownedSpriteTexture?.dispose();
  n.traverse((m) => {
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
