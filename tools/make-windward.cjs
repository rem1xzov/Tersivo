/** Deterministic editable demonstration; no external art or runtime packages. */
const fs = require("node:fs"),
  path = require("node:path"),
  root = path.join(__dirname, "..");
const assets = {},
  ids = {};
for (const [i, [key, name]] of [
  ["relay", "Relay Lantern"],
  ["rotor", "Wind Rotor"],
  ["pine", "Ridge Pine"],
  ["case", "Field Case"],
].entries()) {
  const id = "eb38e6b0-8666-4c44-849b-a5fa25ce8a0" + (i + 1);
  ids[key] = id;
  const doc = JSON.parse(
    fs.readFileSync(path.join(root, "assets/studio-pack", key + ".gltf.json"), "utf8"),
  );
  assets[id] = {
    type: "Model",
    name: name + ".gltf",
    data:
      "data:model/gltf+json;base64," +
      Buffer.from(JSON.stringify(doc)).toString("base64"),
  };
}
const objects = [];
function add(kind, name, p, s = [1, 1, 1], rest = {}) {
  objects.push({
    id: objects.length + 1,
    kind,
    name,
    p,
    s,
    r: [0, 0, 0],
    ...rest,
  });
}
add("Camera", "Station camera", [5, 4.0, 6.7], [1, 1, 1], { r: [-21, 35, 0] });
add("Model", "Wind tower", [1.4, 0, -1.1], [1.35, 1.35, 1.35], {
  asset: ids.rotor,
});
add("Floor", "Basalt footing", [0, -0.22, 0], [6, 0.4, 4.7], {
  color: "#44555e",
  roughness: 0.92,
});
add("Floor", "Moss terrace", [0, -0.036, 0], [5.82, 0.12, 4.52], {
  color: "#7d907a",
  roughness: 1,
});
add("Light", "Late light", [3, 5, 4], [1, 1, 1], {
  intensity: 3.3,
  color: "#ffe1b8",
  light: "Directional",
});
add("Model", "West pine", [-1.88, 0.03, -0.86], [1.03, 1.03, 1.03], {
  asset: ids.pine,
});
add("Model", "Ridge pine", [-1.18, 0.03, -1.39], [0.76, 0.76, 0.76], {
  asset: ids.pine,
  animation: { clip: 0, speed: 0.77 },
});
add("Model", "Equipment", [-1.61, 0.03, 0.87], [0.95, 0.95, 0.95], {
  asset: ids.case,
  r: [0, 16, 0],
});
add("Model", "Relay beacon", [0, 0.03, 0.08], [0.9, 0.9, 0.9], {
  asset: ids.relay,
  role: "Pickup",
  feedback: {
    event: "collect",
    particles: "sparks",
    sound: "chime",
    volume: 0.5,
  },
});
add("Sphere", "Surveyor", [0, 0.45, 1.71], [0.58, 0.58, 0.58], {
  color: "#d4e4dc",
  metalness: 0.18,
  roughness: 0.43,
  speed: 2.2,
  role: "Player",
  body: "Dynamic",
});
for (let n = 0; n < 4; n++)
  add(
    "Floor",
    "Walkway " + (n + 1),
    [0, 0.038, 1.5 - n * 0.48],
    [0.94, 0.04, 0.32],
    { color: n % 2 ? "#a59a7d" : "#afa78b", roughness: 0.96 },
  );
add("Model", "Trail marker", [2.17, 0.03, 1.32], [0.56, 0.56, 0.56], {
  asset: ids.relay,
  animation: { clip: 1, speed: 0.7 },
});
add("Model", "Supply case", [-1.52, 0.04, 0.03], [0.65, 0.65, 0.65], {
  asset: ids.case,
  r: [0, -22, 0],
});
const level = {
  id: "ridge",
  name: "Windward Ridge",
  next: null,
  music: null,
  objects,
};
const sample = {
  version: 3,
  id: "eb38e6b0-8666-4c44-849b-a5fa25ce8f01",
  title: "Windward Station",
  menu: false,
  current: "ridge",
  start: "ridge",
  levels: [level],
  prefabs: [],
  assets,
};
fs.writeFileSync(
  path.join(root, "samples", "WindwardStation.tersivo"),
  JSON.stringify(sample, null, 2) + "\n",
);
