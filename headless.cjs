const path = require("node:path");
const root = path.resolve(process.env.TERSIVO_CORE || "engine");
const wasm = path.join(root, "build/wasm/web/sdk");
const output = path.resolve("node_modules/.cache/tersivo/ecs-basics.mjs");
require("esbuild").buildSync({
  stdin: {
    contents: `
    import {loadEsengineModule,createHeadlessApp,flushPendingRegistrations} from 'esengine'
    import './examples/ecs-basics/src/main.ts'
    const module=await loadEsengineModule(${JSON.stringify(wasm)})
    const app=createHeadlessApp(module)
    flushPendingRegistrations(app)
    for(let i=0;i<120;i++)await app.tick(1/60)
    const entities=Array.from(app.world.getAllEntities())
    console.log("ecs-basics after 120 ticks",entities)
    if(entities.length<3)throw Error('Spawner did not run')
  `,
    resolveDir: root,
  },
  alias: { esengine: path.join(root, "sdk/dist/index.node.js") },
  platform: "node",
  format: "esm",
  bundle: true,
  outfile: output,
});
import(require("node:url").pathToFileURL(output).href);

