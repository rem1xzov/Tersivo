const root = process.env.TERSIVO_CORE || "engine";
const path = require("path");
const js = require("esbuild").buildSync({
  stdin: {
    contents: `
import {World, CommandsInstance} from 'esengine'
import {setupSystem} from './${root}/examples/ecs-basics/src/systems/setup'
import {Spawner} from './${root}/examples/ecs-basics/src/components'
const w=new World(),cmd=new CommandsInstance(w)
setupSystem._fn(cmd)
cmd.flush()
const [id]=w.getAllEntities()
console.log('ecs-basics startup',id,w.get(id,Spawner).interval)
`,
    resolveDir: process.cwd(),
  },
  alias: { esengine: path.resolve(root, "sdk/dist/index.js") },
  platform: "node",
  bundle: true,
  write: false,
});
require("vm").runInThisContext(
  "(function(require){" + js.outputFiles[0].text + "})",
)(require);
