// Drives the actual editor bundle in Chromium. Only the Electron IPC transport is replaced;
// edits pass the production selection revision fence, schema, native WASM Scene and serializer.
const { chromium } = require("playwright"),
  es = require("esbuild"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
async function run() {
  const { Project, core, tmp } = await require("./project-test.cjs").setup();
  let project = new Project(core),
    browser,
    rev = 1,
    playing = false,
    errors = [];
  try {
    const lib = path.join(tmp, "selection.cjs");
    es.buildSync({
      entryPoints: ["src/selection-agent.ts"],
      bundle: true,
      platform: "node",
      outfile: lib,
    });
    const focus = require(lib).selectedAgent({
      current: () => ({
        scene: project.scene,
        projectId: project.info().id,
        sceneId: project.info().current,
        revision: rev,
      }),
      set: (a) => {
        project.scene.run("set", a);
        rev++;
        return { ok: true };
      },
    });
    const scene = () => project.scene,
      rows = () => scene().rows(),
      row = (id) => rows().find((o) => o.id === id);
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: ["--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({
      viewport: { width: 1360, height: 840 },
      locale: "en-US",
    });
    page.setDefaultTimeout(7500);
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.exposeFunction("call", async (op, a) => {
      try {
        if (op === "viewState") {
          const tok = String(rev);
          if (tok === a) return { token: tok, unchanged: true };
          return {
            token: tok,
            revision: rev,
            snapshot: {
              revision: rev,
              campaign: project.info(),
              objects: rows(),
              assets: Object.entries(scene().assets).map(([id, z]) => ({
                id,
                type: z.type,
                name: z.name,
              })),
              game: null,
              errors: [],
              collisions: [],
              platform: "linux",
              native: true,
              count: rows().length,
              playing,
              frame: 0,
              undo: !!scene().past.length,
              redo: !!scene().future.length,
              project: "Components",
            },
          };
        }
        if (op === "selectionUpdate") return focus.update(a);
        if (op === "selectionSet") return focus.set(a);
        if (op === "asset") return scene().assets[a].data;
        if (op === "mcpEvidence") return { external: [] };
        if (op === "key") return { saved: false };
        if (op === "report") {
          errors.push(String(a));
          return {};
        }
        return {};
      } catch (e) {
        return { error: e.message };
      }
    });
    await page.goto(pathToFileURL(path.resolve("index.html")).href);
    const el = (s) => page.locator(s),
      visible = async (s) => await el(s).waitFor({ state: "visible" }),
      hidden = async (s) => await el(s).waitFor({ state: "hidden" }),
      select = async (id) => {
        await page
          .locator("#tree button")
          .filter({
            has: page.locator("small", {
              hasText: new RegExp("^#" + id + "$"),
            }),
          })
          .click();
        await page.waitForFunction(
          (id) => document.getElementById("right").dataset.id === String(id),
          id,
        );
      },
      open = async () => {
        await page.click("#add-component");
        await visible("#component-options");
      },
      add = async (k) => {
        await open();
        await page.click('#component-options [data-component="' + k + '"]');
      },
      choice = (k) => '#component-options [data-component="' + k + '"]',
      until = async (f) => {
        for (let i = 0; i < 60; i++) {
          if (f()) return;
          await new Promise((r) => setTimeout(r, 50));
        }
        assert(f());
      };
    await select(2);
    for (const s of [
      "#trigger-panel",
      "#door-panel",
      "#component2d",
      "#studioEvents",
      "#role",
      "#body",
    ])
      await hidden(s);
    for (const s of [
      "#fields",
      "#surface",
      "#objectAsk",
      "#editScript",
      "#add-component",
    ])
      await visible(s);
    await hidden("#spin-component");
    await add("spin");await visible("#spin-component");
    await page.selectOption('#spin-component [name="axis"]',"z");
    await page.fill('#spin-component [name="speed"]',"-90");
    await page.click('#spin-component [type="submit"]');
    await until(()=>row(2).spin?.axis==="z"&&row(2).spin.degreesPerSecond===-90);
    await page.click('#spin-component [type="button"]');await hidden("#spin-component");
    assert.equal(row(2).spin,null);
    // Create both opt-in 3D components through the actual editor, edit their
    // controls, then remove them. Plain legacy objects must not show empty panels.
    await hidden("#character-3d-components");
    await add("character3d");
    await visible("#character3d-component");
    assert.equal(row(2).role,"Player");
    await page.selectOption('#character3d-component [name="view"]',"first");
    await page.fill('#character3d-component [name="jumpSpeed"]',"6");
    await page.click('#character3d-component [type="submit"]');
    await until(()=>row(2).character3d?.view==="first" && row(2).character3d.jumpSpeed===6);
    await add("collider3d");
    await visible("#collider3d-component");
    await el("#collider3d-component").getByRole("button",{name:"Add shape",exact:true}).click();
    await el('#collider3d-component [name="size"]').nth(3).fill("2");
    await page.click('#collider3d-component [type="submit"]');
    await until(()=>row(2).collider3d?.parts?.[1]?.size[0]===2);
    await el("#collider3d-component").getByRole("button",{name:"Remove component",exact:true}).click();
    await hidden("#collider3d-component");
    await el("#character3d-component").getByRole("button",{name:"Remove component",exact:true}).click();
    await hidden("#character-3d-components");
    await page.selectOption("#role","None");
    await until(()=>row(2).role==="None");
    await hidden("#rpg-behavior");
    await add("rpg-quest");
    await visible("#rpg-behavior form");
    await el('#rpg-behavior [name="key"]').fill("prism");
    await el('#rpg-behavior [name="title"]').fill("Return the lamp");
    await page.click('#rpg-behavior [type="submit"]');
    await until(()=>row(2).rpg?.key==="prism"&&row(2).rpg?.title==="Return the lamp");
    await page.click('#rpg-behavior [type="button"]');
    await hidden("#rpg-behavior");
    assert(!row(2).rpg);
    await add("rpg-npc");
    await visible("#rpg-behavior form");
    await el('#rpg-behavior [name="speed"]').fill("1.5");
    await el('#rpg-behavior [name="patrol"]').fill("0, 0\n2, 1");
    await el('#rpg-behavior [name="dialogue"]').fill("Hello.\nGo to the lighthouse.");
    await page.click('#rpg-behavior [type="submit"]');
    await until(()=>row(2).rpg?.dialogue?.length===2&&row(2).rpg?.patrol?.length===2);
    assert.deepEqual(row(2).rpg.patrol,[[0,0],[2,1]]);
    await page.click('#rpg-behavior [type="button"]');await hidden("#rpg-behavior");
    await add("rpg-quest");await visible("#rpg-behavior form");
    await el('#rpg-behavior [name="chainId"]').fill("market");
    await el('#rpg-behavior [name="rewardKey"]').fill("Seal");
    await el('#rpg-behavior [name="rewardQuantity"]').fill("2");
    await page.click('#rpg-behavior [type="submit"]');
    await until(()=>row(2).rpg?.chain?.id==="market");
    assert.deepEqual(row(2).rpg.chain,{id:"market",reward:{key:"Seal",amount:2}});
    await page.click('#rpg-behavior [type="button"]');await hidden("#rpg-behavior");
    const take = process.env.TERSIVO_INSPECTOR_SHOTS;
    if (take) {
      fs.mkdirSync(take, { recursive: true });
      await el("#right").screenshot({
        path: path.join(take, "inspector-cube.png"),
      });
    }
    await open();
    assert.equal(await el(choice("sprite")).count(), 0);
    assert.equal(await el(choice("camera")).count(), 0);
    if (take)
      await el("#right").screenshot({
        path: path.join(take, "inspector-add.png"),
      });
    const prior = rev;
    rev++;
    await hidden("#component-options");
    assert.equal(rev, prior + 1);
    await add("trigger");
    await visible("#trigger-panel form");
    assert.equal(row(2).trigger.set, "trigger_2");
    const form = el("#trigger-panel form"),
      input = (k) => form.locator('[name="' + k + '"]');
    await form.locator(".resources summary").click();
    for (const [k, v] of Object.entries({
      resKey: "energy",
      resAdd: "2",
      resLabel: "Сила",
      resClock: "Power",
      resSeconds: "20",
    }))
      await input(k).fill(v);
    await form.locator('[type="submit"]').click();
    await until(() => row(2).trigger.meter?.add === 2);
    assert.deepEqual(row(2).trigger.meter, {
      key: "energy",
      label: "Сила",
      add: 2,
    });
    assert.deepEqual(row(2).trigger.clock, { seconds: 20, label: "Power" });
    await add("door");
    await visible("#door-panel form");
    assert.equal(row(2).body, "Static");
    assert.equal(row(2).door.flag, "have_key");
    await el('#door-panel [name="flag"]').fill("power_on");
    await page.click('#door-panel [type="submit"]');
    await until(() => row(2).door.flag === "power_on");
    await page.click("#openPreferences");
    await page.selectOption("#language", "ru");
    await page.keyboard.press("Escape");
    assert.match(await el("#add-component").innerText(), /Добавить компонент/);
    assert.equal(await el("#door-panel summary").innerText(), "Дверь");
    assert.equal(await el("#door-panel output").innerText(), "Дверь настроена");
    assert.equal(await input("resLabel").inputValue(), "Сила");
    const data = project.serialize();
    project.close();
    project = new Project(core, data);
    rev++;
    await page.waitForTimeout(300);
    await select(1);
    await select(2);
    await visible("#door-panel form");
    await visible("#trigger-panel form");
    assert.equal(
      await el('#door-panel [name="flag"]').inputValue(),
      "power_on",
    );
    playing = true;
    rev++;
    await page.waitForFunction(
      () => document.querySelector("#add-component").disabled,
    );
    assert(await el('#door-panel [type="submit"]').isDisabled());
    assert(await form.locator('[type="submit"]').isDisabled());
    playing = false;
    rev++;
    await page.waitForFunction(
      () => !document.querySelector("#add-component").disabled,
    );
    await page.click('#door-panel [type="button"]');
    await hidden("#door-panel");
    assert(!row(2).door);
    assert.equal(
      row(2).body,
      "Static",
      "remove door must not clear existing physics",
    );
    await page.click("#trigger-panel .remove");
    await hidden("#trigger-panel");
    assert(!row(2).trigger);
    await add("role");
    await visible("#role");
    assert.equal(row(2).role, "Pickup");
    await page.selectOption("#role", "None");
    await hidden("#role");
    assert.equal(row(2).role, "None");
    await page.selectOption("#body", "Dynamic");
    await until(() => row(2).body === "Dynamic");
    await open();
    assert.equal(await el(choice("door")).count(), 0);
    await page.keyboard.press("Escape");
    await page.selectOption("#body", "Off");
    await hidden("#body");
    await add("body");
    await visible("#body");
    assert.equal(row(2).body, "Static");
    await select(3);
    await add("camera");
    await visible("#component2d .camera-fields");
    assert.deepEqual(row(3).camera2d, { height: 8 });
    await select(2);
    await hidden("#component2d");
    await add("sprite");
    await visible("#component2d .sprite-fields");
    assert.equal(row(2).sprite2d.frames, 1);
    await page.click("#component2d .rm");
    await hidden("#component2d");
    assert(!row(2).sprite2d);
    await add("tiles");
    await visible("#component2d .tile-fields");
    assert.deepEqual(row(2).tilemap2d.cells, ["....", "####"]);
    const painter="#component2d .tile-painter ", tool=k=>painter+'[data-tool="'+k+'"]', act=k=>painter+'[data-do="'+k+'"]';
    await page.click(act("add"));await page.fill(tool("name"),"Mist");
    assert.equal(await el(tool("solid")).isChecked(),false);
    assert.match(await el(act("brush")).innerText(),/Кисть/);
    const canvas=el(tool("paint"));await canvas.scrollIntoViewIfNeeded();
    const box=await canvas.boundingBox(), y=box.y+box.height/4;
    await page.mouse.move(box.x+box.width/8,y);await page.mouse.down();
    await page.mouse.move(box.x+box.width*7/8,y,{steps:2});await page.mouse.up();
    assert(!row(2).tilemap2d.layers,"brush must not bypass selection review");
    await page.click(act("erase"));await canvas.focus();await page.keyboard.press("ArrowLeft");await page.keyboard.press("Space");
    await page.click('#component2d button[type="submit"]');
    await until(()=>row(2).tilemap2d.layers?.length===2);
    assert.deepEqual(row(2).tilemap2d.layers[0].cells,["....","####"]);
    assert.deepEqual(row(2).tilemap2d.layers[1].cells,["##.#","...."]);
    assert.equal(row(2).tilemap2d.layers[1].name,"Mist");
    await page.click("#component2d .rm");
    await hidden("#component2d");
    assert(!row(2).tilemap2d);
    await select(3);
    await page.click("#component2d .rm");
    await hidden("#component2d");
    assert(!row(3).camera2d);
    async function sample(name) {
      project.close();
      project = new Project(
        core,
        JSON.parse(
          fs.readFileSync(path.join(require("node:path").resolve(__dirname, ".."), "samples", name + ".tersivo")),
        ),
      );
      rev++;
      await page.waitForFunction(() => document.getElementById("extra").hidden);
    }
    await sample("BatteryVault");
    await select(9);
    await visible("#door-panel form");
    assert.equal(
      await el('#door-panel [name="flag"]').inputValue(),
      row(9).door.flag,
    );
    await hidden("#trigger-panel");
    await select(6);
    await visible("#trigger-panel form");
    await hidden("#door-panel");
    await sample("RailRunner");
    await select(1);
    await visible("#component2d .camera-fields");
    await select(2);
    await visible("#component2d .tile-fields");
    await select(3);
    await visible("#component2d .sprite-fields");
    assert.equal(
      await el('[name="frames"]').inputValue(),
      String(row(3).sprite2d.frames),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS production Chromium inspector + native WASM: plain cube has no inactive sections; scoped Add/edit/remove trigger/door/role/body/2D, stale menu, EN/RU, reopen, Play guard, BatteryVault and RailRunner.",
    );
  } finally {
    await browser?.close();
    project.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
