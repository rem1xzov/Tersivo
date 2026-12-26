// Exercise the shared planner schemas, actual Three.js geometries, both material
// precedence paths and resource cleanup. Native project/export checks follow below.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  es = require("esbuild");
const recipe = {
  parts: [
    {
      shape: "lathe",
      profile: [
        [0, -0.8],
        [0.45, -0.5],
        [0.55, 0.25],
        [0.25, 0.42],
      ],
      segments: 12,
      color: "#ff33ba",
    },
    {
      shape: "extrude",
      outline: [
        [0, 0],
        [0.75, 0],
        [0.75, 0.2],
        [0.3, 0.2],
        [0.3, 0.8],
        [0, 0.8],
      ],
      depth: 0.25,
      p: [0.3, 0, -0.1],
      r: [0, 20, 0],
      color: "#22ffaa",
    },
    { shape: "sphere", s: [0.55, 0.3, 0.5], p: [0, 0.55, 0], roughness: 0.2 },
    { shape: "box", s: [0.2, 0.1, 0.25], p: [0, -0.85, 0], metalness: 0.5 },
  ],
};
function lib(tmp) {
  const dst = path.join(tmp, "geometry.cjs");
  es.buildSync({
    stdin: {
      contents: `export {sceneEdits,manualEdits} from "./scene-contract";export * from "./mesh-recipe"; export {makeNode,disposeNode} from "./visuals";export {checkSemanticProxies,describePlanGeometry} from "./semantic-catalog";export {checkSelectionActions} from "./selection-policy";export {Matrix4,Vector3,Box3} from "three";`,
      resolveDir: path.resolve(__dirname, "../src"),
    },
    outfile: dst,
    platform: "node",
    bundle: true,
    logLevel: "error",
  });
  return require(dst);
}
const create = {
  op: "create",
  kind: "Model",
  name: "Signal beacon",
  mesh: recipe,
};
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-recipe-"));
  try {
    const {
      sceneEdits,
      manualEdits,
      recipeWorldBounds,
      recipeSummary,
      checkRecipeBudget,
      validateRecipeSource,
      meshSchema,
      makeNode,
      disposeNode,
      checkSemanticProxies,
      describePlanGeometry,
      checkSelectionActions,
      Vector3,
      Matrix4,
    } = lib(tmp);
    for (const schema of [sceneEdits, manualEdits])
      assert.deepEqual(schema.action.parse(create), create);
    for (const bad of [
      { parts: [] },
      { parts: Array(17).fill({ shape: "box" }) },
      { parts: Array(16).fill({ shape: "sphere" }) },
      { parts: [{ shape: "sphere", s: [-1, 1, 1] }] },
      { parts: [{ shape: "box", url: "https://example.invalid" }] },
      { parts: [{ shape: "lathe", profile: [] }] },
      {
        parts: [
          {
            shape: "lathe",
            profile: [
              [0, 0],
              [1, 1],
            ],
            segments: 2,
          },
        ],
      },
      {
        parts: [
          {
            shape: "lathe",
            profile: [
              [0, 0],
              [1, -1],
            ],
          },
        ],
      },
      {
        parts: [
          {
            shape: "lathe",
            profile: [
              [0, 0],
              [0, 1],
            ],
          },
        ],
      },
      {
        parts: [
          {
            shape: "extrude",
            outline: [
              [0, 0],
              [1, 1],
              [0, 1],
              [1, 0],
            ],
            depth: 1,
          },
        ],
      },
      {
        parts: [
          {
            shape: "extrude",
            outline: [
              [0, 0],
              [1, 0],
              [2, 0],
              [0, 1],
            ],
            depth: 1,
          },
        ],
      },
      {
        parts: [
          {
            shape: "lathe",
            profile: [
              [1, 0],
              [1, 1],
            ],
            s: [1, Infinity, 1],
          },
        ],
      },
    ])
      assert.equal(meshSchema.safeParse(bad).success, false);
    const sceneMap = new Map(
      Array.from({ length: 32 }, (_, i) => [
        i,
        { mesh: { parts: Array(16).fill({ shape: "box" }) } },
      ]),
    );
    checkRecipeBudget(sceneMap);
    assert.throws(() => checkRecipeBudget(sceneMap, 80, recipe), /budget/);
    checkRecipeBudget(sceneMap, 0, recipe); // replace, never double-count old value
    const manyTriangles = new Map(
      Array.from({ length: 16 }, (_, i) => [
        i,
        { mesh: { parts: Array(11).fill({ shape: "sphere" }) } },
      ]),
    );
    checkRecipeBudget(manyTriangles);
    assert.throws(
      () =>
        checkRecipeBudget(manyTriangles, 20, {
          parts: Array(11).fill({ shape: "sphere" }),
        }),
      /budget/,
    );
    validateRecipeSource(create);
    for (const other of [
      { asset: "123" },
      { kind: "Cube" },
      { animation: { clip: 0 } },
      { body: "Dynamic" },
      { role: "Player" },
      { sprite2d: {} },
    ])
      assert.throws(() => validateRecipeSource({ ...create, ...other }));
    const proxy = {
      ...create,
      name: "Small house",
      mesh: { parts: [{ shape: "box" }] },
    };
    assert.throws(() => checkSemanticProxies([proxy]), /primitive/i);
    assert.match(
      describePlanGeometry("", [{ ...proxy, name: "Car" }], "Car"),
      /1 × Cube/,
    );
    assert.match(describePlanGeometry("", [create], "beacon"), /parts: 4/);
    assert.equal(
      checkSelectionActions([{ ...create, parent: 7 }], {
        focus: { id: 7, kind: "Group" },
        children: [],
        assets: { entries: [] },
      }),
      true,
    );
    assert.throws(() =>
      checkSelectionActions([{ ...create, parent: 8 }], {
        focus: { id: 7, kind: "Group" },
        children: [],
        assets: { entries: [] },
      }),
    );
    const n = makeNode(create);
    assert.equal(n.children.length, 4);
    assert.deepEqual(
      n.children.map((n) => n.geometry.type),
      ["LatheGeometry", "ExtrudeGeometry", "SphereGeometry", "BoxGeometry"],
    );
    assert.deepEqual(
      n.children.slice(0, 2).map((n) => n.material.color.getHexString()),
      ["ff33ba", "22ffaa"],
    );
    assert.equal(n.children[2].material.roughness, 0.2);
    assert.equal(n.children[3].material.metalness, 0.5);
    const override = makeNode({ ...create, color: "#3366aa", roughness: 0.4 });
    assert(
      override.children.every(
        (c) =>
          c.material.color.getHexString() === "3366aa" &&
          c.material.roughness === 0.4,
      ),
    );
    disposeNode(override);
    n.rotation.set(0.3, 0.4, 0.5, "YXZ");
    n.position.set(1, 2, -3);
    n.scale.set(-1.5, 0.9, 1.3);
    n.updateMatrixWorld(true);
    const b = recipeWorldBounds(recipe, n.matrixWorld).expandByScalar(1e-5),
      v = new Vector3();
    let triangles = 0,
      freed = 0;
    for (const c of n.children) {
      const g = c.geometry,
        pts = g.getAttribute("position");
      triangles += (g.index?.count ?? pts.count) / 3;
      for (let i = 0; i < pts.count; i++)
        assert(
          b.containsPoint(
            v.fromBufferAttribute(pts, i).applyMatrix4(c.matrixWorld),
          ),
        );
      g.addEventListener("dispose", () => freed++);
      c.material.addEventListener("dispose", () => freed++);
    }
    assert.equal(triangles, recipeSummary(recipe).trianglesMax);
    disposeNode(n);
    assert.equal(freed, 8);
    console.log(
      "PASS bounded recipes, arbitrary lathe + concave extrusion, typed edit/selection contracts, actual mesh bounds/face counts/materials/disposal.",
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
module.exports = { recipe, create, main };
if (require.main === module)
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
