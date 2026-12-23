export const kitCatalog = [
  {
    key: "relay",
    id: "eb38e6b0-8666-4c44-849b-a5fa25ce8a01",
    name: "Relay Lantern",
    detail: "Rotating field signal",
  },
  {
    key: "rotor",
    id: "eb38e6b0-8666-4c44-849b-a5fa25ce8a02",
    name: "Wind Rotor",
    detail: "Three-blade wind rotor",
  },
  {
    key: "pine",
    id: "eb38e6b0-8666-4c44-849b-a5fa25ce8a03",
    name: "Ridge Pine",
    detail: "Wind-animated conifer",
  },
  {
    key: "case",
    id: "eb38e6b0-8666-4c44-849b-a5fa25ce8a04",
    name: "Field Case",
    detail: "Reinforced equipment case",
  },
] as const;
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
