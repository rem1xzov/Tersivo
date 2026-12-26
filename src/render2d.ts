import { tileLayers, tileMask, NORTH, EAST, SOUTH, WEST } from "./tilemap";
import * as T from "three";
export function makeCamera2D(height: number) {
  const camera = new T.OrthographicCamera(
    -1,
    1,
    height / 2,
    -height / 2,
    0.05,
    500,
  );
  camera.userData.orthoHeight = height;
  return camera;
}
export function sizeCamera2D(camera, aspect: number) {
  if (!camera?.isOrthographicCamera) return false;
  const h = camera.userData.orthoHeight || 10,
    w = h * Math.max(0.01, aspect);
  if (camera.left !== -w / 2 || camera.top !== h / 2) {
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.updateProjectionMatrix();
  }
  return true;
}
export function stepSprite(node, s, time: number) {
  if (!s || !node?.geometry?.attributes.uv) return;
  const frame = Math.floor(Math.max(0, time) * s.fps) % s.frames;
  if (node.userData.atlasFrame === frame) return;
  const u = (frame % s.columns) / s.columns,
    v = 1 - Math.floor(frame / s.columns) / s.rows,
    du = 1 / s.columns,
    dv = 1 / s.rows,
    uv = node.geometry.attributes.uv;
  uv.setXY(0, u, v);
  uv.setXY(1, u + du, v);
  uv.setXY(2, u, v - dv);
  uv.setXY(3, u + du, v - dv);
  uv.needsUpdate = true;
  node.userData.atlasFrame = frame;
}
export function makeSprite2D(o, getTexture, changed) {
  const material = new T.MeshBasicMaterial({
    color: o.color || "#ffffff",
    alphaTest: 0.1,
    side: T.DoubleSide,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), material);
  mesh.geometry.translate(0, 0, 0.03);
  stepSprite(mesh, o.sprite2d, 0);
  if (o.texture)
    getTexture(o.texture, true)
      .then((source) => {
        if (mesh.userData.expired) return;
        const map = source.clone();
        map.magFilter = map.minFilter = T.NearestFilter;
        map.generateMipmaps = false;
        map.needsUpdate = true;
        mesh.userData.ownedSpriteTexture = map;
        material.map = map;
        material.needsUpdate = true;
        changed();
      })
      .catch((e) => (globalThis as any).call?.("report", String(e)));
  return mesh;
}
// One colored mesh for the whole map, not a scene object/draw call per tile.
// Only the top painted layer at a cell is visible (opaque tiles). Edges use
// that layer's own neighbors, so decoration never joins unrelated terrain.
export function makeTiles2D(o) {
  const layers = tileLayers(o.tilemap2d, o.color),
    { size } = o.tilemap2d;
  const pos: number[] = [],
    col: number[] = [];
  const tones = layers.map(({ color }) => {
    const main = new T.Color(color);
    return {
      main,
      edge: main.clone().lerp(new T.Color("#d0ffcd"), 0.45),
      shade: main.clone().multiplyScalar(0.53),
    };
  });
  function quad(x: number, y: number, w: number, h: number, c: T.Color) {
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      pos.push((x + dx * w) * size, (y + dy * h) * size, 0);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let row = 0; row < layers[0].cells.length; row++)
    for (let x = 0; x < layers[0].cells[row].length; x++) {
      let i = layers.length - 1;
      while (i >= 0 && layers[i].cells[row][x] !== "#") i--;
      if (i < 0) continue;
      const y = layers[i].cells.length - row - 1,
        mask = tileMask(layers[i].cells, x, row);
      // Disjoint rectangles: no coplanar overlap or z-fighting.
      const t = mask & NORTH ? 0 : 0.13,
        b = mask & SOUTH ? 0 : 0.1,
        l = mask & WEST ? 0 : 0.08,
        r = mask & EAST ? 0 : 0.08;
      const { edge, main, shade } = tones[i],
        h = 1 - t - b;
      if (t) quad(x, y + 1 - t, 1, t, edge);
      if (b) quad(x, y, 1, b, shade);
      if (l) quad(x, y + b, l, h, edge);
      if (r) quad(x + 1 - r, y + b, r, h, shade);
      quad(x + l, y + b, 1 - l - r, h, main);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  return new T.Mesh(
    g,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
}
