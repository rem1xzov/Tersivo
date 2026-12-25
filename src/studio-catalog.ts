import { worldCatalog } from "./asset-registry";
export const kitCatalog = worldCatalog
  .filter((a) => a.pack === "studio")
  .map((a) => ({ key: a.key, id: a.id, name: a.name, detail: a.description }));
export const materialPresets = [
  { name: "Chalk", color: "#e5dfcd", roughness: 0.94, metalness: 0 },
  { name: "Terracotta", color: "#c17c60", roughness: 0.82, metalness: 0 },
  {
    name: "Brushed copper",
    color: "#cf926f",
    roughness: 0.37,
    metalness: 0.74,
  },
  { name: "Sea enamel", color: "#6da69d", roughness: 0.22, metalness: 0.24 },
] as const;
