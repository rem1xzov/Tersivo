import test from "node:test";
import assert from "node:assert/strict";
import { reconcileSceneNodes } from "../src/viewport-cache.mjs";
const make = () => ({
  userData: {},
  children: new Set(),
  parent: null,
  add(n) {
    n.parent?.children.delete(n);
    this.children.add(n);
    n.parent = this;
  },
});
test("viewport retains unaffected nodes across selection, edit, undo and reparent", () => {
  const root = make(),
    nodes = new Map(),
    freed = [];
  let allocations = 0;
  const sync = (rows) =>
    reconcileSceneNodes(
      rows,
      nodes,
      root,
      () => (++allocations, make()),
      (n) => {
        freed.push(n);
        n.parent?.children.delete(n);
        for (const child of n.children) child.parent = null;
        n.children.clear();
      },
    );
  const a = { id: 1, kind: "Group", name: "Parent" },
    b = { id: 2, kind: "Cube", parent: 1 },
    c = { id: 3, kind: "Sphere" };
  sync([a, b, c]);
  const [group, cube, ball] = [nodes.get(1), nodes.get(2), nodes.get(3)];
  sync([a, { ...b, p: [2, 3, 4], name: "renamed", script: "foo" }, c]);
  assert.equal(allocations, 3);
  assert.equal(nodes.get(2), cube);
  assert.equal(cube.parent, group);
  sync([{ ...a, kind: "Cube", color: "#abcdef" }, b, c]);
  assert.deepEqual(freed, [group]);
  assert.equal(cube.parent, nodes.get(1));
  assert.equal(nodes.get(3), ball);
  sync([{ ...b, parent: null }, c]);
  assert.equal(cube.parent, root);
  assert.equal(nodes.has(1), false);
  assert.equal(nodes.get(3), ball);
  sync([a, b, c]);
  assert.equal(cube.parent, nodes.get(1));
});
test("reopening a document with reused UUIDs replaces old visual nodes",()=>{
 const root=make(),nodes=new Map(),disposed=[];
 const load=scope=>reconcileSceneNodes([{id:1,kind:"Cube",texture:"same"}],nodes,root,make,n=>disposed.push(n),scope);
 load(1);const first=nodes.get(1);load(1);assert.equal(nodes.get(1),first);
 load(2);assert.notEqual(nodes.get(1),first);assert.deepEqual(disposed,[first]);
});
