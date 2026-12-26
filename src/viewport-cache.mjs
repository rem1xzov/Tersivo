// Inputs are already validated by Scene. Store only fields that require a
// different GPU node. Selecting, renaming or moving an entity reuses its mesh.
function visualKey(o,scope) {
  return JSON.stringify([
    scope,o.kind,
    o.asset,
    o.mesh,
    o.texture,
    o.color,
    o.roughness,
    o.metalness,
    o.light,
    o.intensity,
    o.camera2d,
    o.sprite2d,
    o.tilemap2d,
    o.terrain,
    o.animation,
    o.character3d?.clips,
    !!o.character3d,
  ]);
}
export function reconcileSceneNodes(rows, nodes, root, create, dispose,scope=0) {
  const keep = new Set();
  for (const o of rows) {
    keep.add(o.id);
    const key = visualKey(o,scope);
    const prev = nodes.get(o.id);
    if (prev?.userData.visualKey === key) continue;
    if (prev) dispose(prev);
    const node = create(o);
    node.userData.editorId = o.id;
    node.userData.visualKey = key;
    nodes.set(o.id, node);
  }
  for (const [id, n] of nodes) {
    if (!keep.has(id)) {
      dispose(n);
      nodes.delete(id);
    }
  }
  for (const o of rows) {
    const n = nodes.get(o.id),
      parent = nodes.get(o.parent) || root;
    if (n.parent !== parent) parent.add(n);
  }
}
