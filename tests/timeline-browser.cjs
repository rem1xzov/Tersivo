// Production inspector/selection path and UI designer in Chromium, native
// C++/WASM project edits behind IPC, then the actual standalone HTML player.
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  { pathToFileURL } = require("node:url"),
  es = require("esbuild"),
  { chromium } = require("playwright");
const { setup } = require("./project-test.cjs");
(async () => {
  const { Project, core, tmp, out, exportGame } = await setup(),
    p = new Project(core);
  let browser,
    revision = 0;
  try {
    const id = p.scene.run("create", { kind: "Cube", name: "Panel" });
    p.edit({
      op: "setGameUI",
      widgets: [{ id: "notice", kind: "label", label: "Signal" }],
    });
    const main = path.join(tmp, "selection.cjs");
    es.buildSync({
      entryPoints: ["src/selection-agent.ts"],
      bundle: true,
      platform: "node",
      outfile: main,
      logLevel: "error",
    });
    const selected = require(main).selectedAgent({
      current: () => ({
        scene: p.scene,
        projectId: p.info().id,
        sceneId: p.info().current,
        revision,
      }),
      set: (a) => {
        p.scene.run("set", a);
        revision++;
        return { ok: true };
      },
    });
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    });
    const page = await browser.newPage({
      locale: "ru-RU",
      viewport: { width: 980, height: 735 },
    });
    const errors = [],
      network = [];
    const track = (pg) => {
      pg.on("pageerror", (err) => errors.push(String(err)));
      pg.on("request", (r) => {
        if (/^https?:/.test(r.url())) network.push(r.url());
      });
    };
    track(page);
    const ed = es.buildSync({
      stdin: {
        resolveDir: path.resolve("src"),
        contents:
          'export {syncComponentPicker} from "./inspector-components";export {syncSelection,patchSelection} from "./selection-ui";export {syncGameUI} from "./game-ui-editor";export {initLocale} from "./i18n";',
      },
      globalName: "Editor",
      bundle: true,
      platform: "browser",
      write: false,
      loader: { ".css": "empty" },
      logLevel: "error",
    }).outputFiles[0].text;
    await page.setContent(
      '<main id="host"><output></output></main><div id="port"></div><div id="extra"></div>',
    );
    await page.addStyleTag({ path: path.resolve("src/timeline.css") });
    await page.addScriptTag({ content: ed });
    await page.exposeFunction("request", (op, a) => {
      if (op === "selectionUpdate") return selected.update(a);
      if (op === "selectionSet") return selected.set(a);
      if (op === "project_edit") {
        p.edit(a);
        revision++;
        return { ok: true };
      }
      throw Error(op);
    });
    await page.exposeFunction("snapshot", () => ({
      revision,
      campaign: p.info(),
      objects: p.scene.rows(),
      playing: false,
    }));
    await page.evaluate(async (id) => {
      Editor.initLocale();
      window.refresh = async () => {
        const s = await window.snapshot();
        Editor.syncSelection(s, id, s.revision);
        const r = s.objects.find((o) => o.id === id);
        Editor.syncComponentPicker(r, s.objects, false, Editor.patchSelection);
        Editor.syncGameUI(document.querySelector("#host"), s);
      };
      window.call = async (op, a) => {
        try {
          return await window.request(op, a);
        } finally {
          if (op === "selectionSet" || op === "project_edit")
            await window.refresh();
        }
      };
      await window.refresh();
    }, id);
    await page.click("#add-component");
    await page.getByRole("button", { name: /Анимация свойств/ }).click();
    await page.click("#timeline-edit");
    await page.getByRole("dialog", { name: "Редактор анимации" }).waitFor();
    await page.fill("#tl-time", "0.5");
    await page.fill("#tl-value", "25");
    await page.click("#tl-key");
    assert.match(await page.locator("#tl-sample").textContent(), /25/);
    await page.fill("#tl-name", "Awake");
    await page.click("#tl-add-state");
    await page.locator("#tl-states button").filter({ hasText: "Idle" }).click();
    await page.selectOption("#tl-when", "held");
    await page.fill("#tl-arg", "KeyE");
    await page.click("#tl-add-edge");
    await page.click("#tl-save");
    await page.locator("#timeline-editor").waitFor({ state: "detached" });
    const g = p.scene.items.get(id).timeline;
    assert.equal(g.states.length, 2);
    assert.deepEqual(g.states[0].tracks[0].keys[1], [0.5, 25]);
    assert.deepEqual(g.transitions[0].when, { on: "held", key: "KeyE" });
    await page.click("#timeline-edit");
    await page.fill("#tl-value", "81");
    await page.click("#tl-key");
    await page.click("#tl-cancel");
    assert.equal(
      p.scene.items.get(id).timeline.states[0].tracks[0].keys[0][1],
      0,
    );
    await page.click("#game-ui-edit");
    await page.click("#gw-timeline");
    // Make the initial state hold opacity .2, then fade to .8 while E is held.
    for (const time of [0, 1]) {
      await page.fill("#tl-time", String(time));
      await page.fill("#tl-value", "0.2");
      await page.click("#tl-key");
    }
    await page.fill("#tl-name", "Bright");
    await page.click("#tl-add-state");
    for (const time of [0, 1]) {
      await page.fill("#tl-time", String(time));
      await page.fill("#tl-value", "0.8");
      await page.click("#tl-key");
    }
    await page.locator("#tl-states button").filter({ hasText: "Idle" }).click();
    await page.selectOption("#tl-when", "held");
    await page.fill("#tl-arg", "KeyE");
    await page.click("#tl-add-edge");
    await page.click("#tl-save");
    await page.locator("#timeline-editor").waitFor({ state: "detached" });
    await page.click("#gw-save");
    await page.locator("#game-ui-designer").waitFor({ state: "hidden" });
    assert.equal(p.info().ui[0].timeline.states.length, 2);
    for (const f of [
      "NOTICE",
      "LICENSE",
      "Dependencies.txt",
      "THREE-LICENSE",
      "player.js",
    ])
      fs.copyFileSync(
        path.resolve(process.env.TERSIVO_OUT || "out", f),
        path.join(out, f),
      );
    fs.copyFileSync("LICENSE", path.join(tmp, "LICENSE"));
    const exported = await exportGame(tmp, "web", p.scene, p.serialize()),
      game = await browser.newPage({ viewport: { width: 760, height: 480 } });
    track(game);
    await game.goto(pathToFileURL(exported.entry).href);
    const opacity = (v) =>
      game.waitForFunction(
        (v) =>
          Math.abs(
            Number(
              document.querySelector('[data-id="notice"]')?.style.opacity ?? -1,
            ) - v,
          ) < 0.001,
        v,
      );
    await opacity(0.2);
    await game.keyboard.down("e");
    await opacity(0.8);
    await game.keyboard.up("e");
    assert.equal(await game.locator("canvas").count(), 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log(
      "PASS timeline: RU inspector create/edit/save and cancel, visual key + guard authoring, nested HUD designer, offline WebGL export responds to real keyboard.",
    );
  } finally {
    await browser?.close();
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
