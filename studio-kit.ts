import relay from "./studio-pack/relay.gltf.json";
import rotor from "./studio-pack/rotor.gltf.json";
import pine from "./studio-pack/pine.gltf.json";
import crate from "./studio-pack/case.gltf.json";
import { kitCatalog } from "./studio-catalog";
const models = { relay, rotor, pine, case: crate };
export function studioAsset(key: unknown) {
  const item = kitCatalog.find((x) => x.key === key);
  if (!item) throw Error("Unknown Field Kit model");
  const source = models[item.key];
  return {
    id: item.id,
    type: "Model" as const,
    name: item.name + ".gltf",
    data:
      "data:model/gltf+json;base64," +
      Buffer.from(JSON.stringify(source)).toString("base64"),
  };
}
