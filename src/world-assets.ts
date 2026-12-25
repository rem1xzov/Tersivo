// Host-only static glTF assets. Never fetch at runtime.
import { worldCatalog, keyForAsset } from "./asset-registry";
import { studioAsset } from "./studio-kit";
import cottage from "../assets/world-pack/cottage.gltf.json";
import lodge from "../assets/world-pack/lodge.gltf.json";
import oak from "../assets/world-pack/oak.gltf.json";
import birch from "../assets/world-pack/birch.gltf.json";
import meadow from "../assets/world-pack/meadow.gltf.json";
import fence from "../assets/world-pack/fence.gltf.json";
import rock from "../assets/world-pack/rock.gltf.json";
const sources = { cottage, lodge, oak, birch, meadow, fence, rock },
  cache = new Map();
export function worldAsset(id: string) {
  const item = keyForAsset(id);
  if (!item) throw Error("Unknown bundled asset");
  if (!cache.has(id)) {
    if (item.pack === "world") {
      const raw = sources[item.key];
      cache.set(id, {
        type: "Model",
        name: item.name + ".gltf",
        data:
          "data:model/gltf+json;base64," +
          Buffer.from(JSON.stringify(raw)).toString("base64"),
      });
    } else {
      const { id: legacy, ...asset } = studioAsset(item.key);
      cache.set(id, asset);
    }
  }
  return cache.get(id);
}
// Copy on write: discarded previews and failing batches cannot import into the live project.
export function attachWorldAssets(assets, actions) {
  const needed = new Set<string>();
  for (const a of actions)
    if (
      a.op === "create" &&
      a.kind === "Model" &&
      a.asset &&
      !assets[a.asset] &&
      keyForAsset(a.asset)
    )
      needed.add(a.asset);
  if (!needed.size) return assets;
  if (Object.keys(assets).length + needed.size > 1024)
    throw Error("Project asset limit reached");
  let bytes = Object.values(assets).reduce(
    (n: number, a: any) => n + a.data.length,
    0,
  ) as number;
  const next = { ...assets };
  for (const id of needed) {
    const a = worldAsset(id);
    bytes += a.data.length;
    if (bytes > 140000000) throw Error("Project asset limit reached");
    next[id] = a;
  }
  return next;
}
export { worldCatalog };
