// Real HTML export smoke. The only input is the shipped RailRunner project;
// keyboard events drive the exported game; no injection into the simulation.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
async function test() {
  const root = path.resolve(__dirname, ".."),
    temp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-platformer-web-"));
  let browser;
  try {
    const out = path.join(temp, "out");
    fs.mkdirSync(out);
    for (const n of [
      "player.js",
      "Dependencies.txt",
      "THREE-LICENSE",
      "LICENSE",
      "NOTICE",
    ])
      fs.copyFileSync(path.join(root, "out", n), path.join(out, n));
    fs.copyFileSync(path.join(root, "LICENSE"), path.join(temp, "LICENSE"));
    const api = path.join(out, "export-probe.cjs");
    require("esbuild").buildSync({
      stdin: {
        contents: `export * from './export'; export {initialize} from './simulation'`,
        resolveDir: path.join(root,"src"),
      },
      platform: "node",
      bundle: true,
      outfile: api,
    });
    const { exportGame, initialize } = require(api);
    await initialize();
    const source = JSON.parse(
      fs.readFileSync(path.join(root, "samples/RailRunner.tersivo"), "utf8"),
    );
    const result = await exportGame(temp, "web", {
      rows: () => structuredClone(source.objects),
      assets: source.assets,
    });
    const { chromium } = require("playwright");
    browser = await chromium.launch({
      ...(process.env.CHROME_EXECUTABLE
        ? { executablePath: process.env.CHROME_EXECUTABLE }
        : {}),
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    });
    const page = await browser.newPage({
        viewport: { width: 960, height: 600 },
        locale: "en-US",
      }),
      errors = [],
      network = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (req) => {
      if (/^https?:/.test(req.url())) network.push(req.url());
    });
    await page.goto(require("node:url").pathToFileURL(result.entry).href);
    await page.waitForFunction(() =>
      document.querySelector("#hud")?.textContent?.includes("0 / 3"),
    );
    assert(
      await page.locator("canvas").evaluate((c) => !!c.getContext("webgl2")),
    );
    assert.match(await page.locator("#hud").innerText(), /A\/D/); // Use a real screenshot to catch a blank/white mesh despite a successful scoreboard.
    let visible = false;
    for (let i = 0; i < 8 && !visible; i++) {
      const shot = await page.screenshot();
      visible = await page.evaluate(async (data) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
          bitmap = await createImageBitmap(
            new Blob([bytes], { type: "image/png" }),
          );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const pixels = ctx.getImageData(
          0,
          100,
          canvas.width,
          canvas.height - 100,
        ).data;
        let mint = 0,
          gold = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (
            Math.abs(pixels[i] - 123) < 4 &&
            Math.abs(pixels[i + 1] - 234) < 4 &&
            Math.abs(pixels[i + 2] - 201) < 4
          )
            mint++;
          if (
            Math.abs(pixels[i] - 250) < 4 &&
            Math.abs(pixels[i + 1] - 193) < 4 &&
            Math.abs(pixels[i + 2] - 78) < 4
          )
            gold++;
        }
        return mint > 30 && gold > 80;
      }, shot.toString("base64"));
      if (visible && process.env.TERSIVO_PLATFORMER_SHOT)
        fs.writeFileSync(process.env.TERSIVO_PLATFORMER_SHOT, shot);
    }
    assert(
      visible,
      "expected real courier and token pixels from the bundled PNG atlases in the side-view framebuffer",
    );
    await page.keyboard.down("d");
    await page.waitForFunction(
      () => document.querySelector("#hud")?.textContent?.includes("You win"),
      null,
      { timeout: 15000 },
    );
    await page.keyboard.up("d");
    assert.match(await page.locator("#hud").innerText(), /3 \/ 3/);
    await page.keyboard.press("r");
    await page.waitForFunction(() =>
      document.querySelector("#hud")?.textContent?.includes("0 / 3"),
    );
    // Export again with two solid layers splitting the existing route and a non-solid
    // art column across the player's path. Traversal must work without jumps.
    const rail=source.objects.find(o=>o.tilemap2d), {cells,size}=rail.tilemap2d;
    rail.tilemap2d={size,layers:[0,1].map(parity=>({name:"Rail "+parity,color:rail.color,solid:true,
      cells:cells.map(row=>Array.from(row,(v,x)=>x%2===parity?v:".").join(""))})).concat([{
      name:"Banner",color:"#eb8be9",solid:false,cells:cells.map(row=>Array.from(row,(_,x)=>x===4?"#":".").join(""))
    }])};
    const second=await exportGame(temp,"web",{rows:()=>structuredClone(source.objects),assets:source.assets});
    await page.goto(require("node:url").pathToFileURL(second.entry).href);
    await page.waitForFunction(()=>document.querySelector("#hud")?.textContent?.includes("0 / 3"));
    await page.keyboard.down("d");
    await page.waitForFunction(()=>document.querySelector("#hud")?.textContent?.includes("You win"),null,{timeout:15000});
    await page.keyboard.up("d");
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log(
      "PASS actual exported offline RailRunner HTML: WebGL2 side view, A/D, all three pickups, win, keyboard restart; layered rail and non-solid artwork also traversed; no external requests",
    );
  } finally {
    if (browser) await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
