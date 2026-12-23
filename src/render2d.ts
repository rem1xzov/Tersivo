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
// One batched mesh per tilemap, not a draw call / allocation per grid cell.
export function makeTiles2D(o) {
  const { cells, size } = o.tilemap2d,
    pos = [],
    col = [];
  const main = new T.Color(o.color || "#34786f");
  const foot = main.clone().multiplyScalar(0.6),
    edge = main.clone().lerp(new T.Color("#a1e5b3"), 0.55),
    ink = main.clone().multiplyScalar(0.83);
  function quad(x, y, w, h, c) {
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
  for (let r = 0; r < cells.length; r++) {
    let row = cells[r];
    const y = cells.length - 1 - r;
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "#") continue;
      const top = r === 0 || cells[r - 1][x] !== "#";
      quad(x, y, 1, 0.16, foot);
      quad(x, y + 0.16, 1, top ? 0.72 : 0.84, main);
      if (top) quad(x, y + 0.88, 1, 0.12, edge);
      quad(x + 0.09, y + 0.32, 0.1, 0.08, ink);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  return new T.Mesh(
    g,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
}
