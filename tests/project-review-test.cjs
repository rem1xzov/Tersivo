// Exercise the real renderer controls and native campaign manager together; stub
// Electron IPC and a provider reply, not the editor/project/physics implementation.
const es = require("esbuild"),
  { chromium } = require("playwright"),
  path = require("node:path"),
  fs = require("fs"),
  assert = require("node:assert/strict");
const { setup, sample } = require("./project-test.cjs");
(async () => {
  const { Project, tmp, core } = await setup(),
    target = path.join(tmp, "manager.cjs");
  es.buildSync({
    entryPoints: ["src/campaign-api.ts"],
    bundle: true,
    platform: "node",
    external: ["koffi", "electron"],
    outfile: target,
    alias: {
      esengine: path.resolve(
        process.env.TERSIVO_CORE || "engine",
        "sdk/dist/index.js",
      ),
    },
  });
  const { campaignController } = require(target);
  let p = new Project(core, sample()),
    revision = 8,
    browser,
    planCalls = 0;
  const ctrl = campaignController({
    get: () => ({ p, revision }),
    swap(next) {
      p = next;
      return ++revision;
    },
    model: async () => {
      planCalls++;
      return {
        actions: [{ op: "renameLevel", level: "east", name: "North Dock" }],
      };
    },
  });
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
    });
    const page = await browser.newPage();
    await page.setContent(
      '<section id="host"></section><input id="url" value="http://localhost:11434/v1/chat/completions"><input id="model" value="fixture"><input id="format" value="Chat">',
    );
    await page.exposeFunction("ipc", async (op, a) => {
      if (op === "projectReview") return ctrl.review();
      if (op === "projectDecision") return ctrl.decision(a.id, a.approve);
      if (op === "projectRollback") return ctrl.revert();
      if (op === "projectAgentPlan") return ctrl.plan(a);
      throw Error(op);
    });
    await page.exposeFunction("state", () => ({ s: ctrl.info(), r: revision }));
    const ui = es.buildSync({
      stdin: {
        contents:
          'import {syncProjectReview} from "./project-review";import {setLanguage} from "./i18n";Object.assign(window,{syncProjectReview,setLanguage});',
        resolveDir: require("node:path").resolve(__dirname, "../src"),
      },
      bundle: true,
      platform: "browser",
      write: false,
    }).outputFiles[0].text;
    await page.addScriptTag({ content: ui });
    await page.evaluate(() => {
      window.paint = async () => {
        const { s, r } = await window.state();
        window.syncProjectReview(document.getElementById("host"), s, r, false);
      };
      window.call = async (op, a) => {
        const r = await window.ipc(op, a);
        await window.paint();
        return r;
      };
    });
    const paint = () => page.evaluate(() => window.paint());
    await paint();
    // External staged change must surface without the reviewer opening any hidden advanced tabs.
    const proposal = ctrl.propose(
      {
        revision,
        actions: [{ op: "menu", enabled: true, title: "<b>Untrusted</b>" }],
      },
      "External MCP",
    );
    await paint();
    await page.locator("#campaign-decline").waitFor();
    assert.equal(await page.locator("#campaign-summary b").count(), 0);
    assert(
      (await page.locator("#campaign-summary").innerText()).includes(
        "<b>Untrusted</b>",
      ),
    );
    assert.equal(p.doc.title, "Twin Beacons");
    await page.locator("#campaign-decline").click();
    await page.waitForFunction(() =>
      document
        .querySelector("#campaign-review-out")
        .textContent.includes("Declined"),
    );
    assert.equal(ctrl.status(proposal.id).status, "declined");
    await page
      .locator("#campaign-request")
      .fill("Rename East dock to North Dock");
    await page.locator("#campaign-plan").click();
    await page.locator("#campaign-approve").waitFor();
    assert.equal(planCalls, 1);
    assert.equal(p.doc.levels[0].name, "East dock");
    await page.locator("#campaign-approve").click();
    await page.waitForFunction(() =>
      document
        .querySelector("#campaign-review-out")
        .textContent.includes("committed"),
    );
    assert.equal(p.doc.levels[0].name, "North Dock");
    await page.locator("#campaign-rollback").click();
    await page.waitForFunction(() =>
      document
        .querySelector("#campaign-review-out")
        .textContent.includes("Reverted"),
    );
    assert.equal(p.doc.levels[0].name, "East dock");
    await page.evaluate(() => window.setLanguage("ru"));
    assert.equal(
      await page.locator("#campaign-review>summary").innerText(),
      "Агент проекта",
    );
    console.log(
      "PASS: real review UI + native project transaction: escaped external proposal, reject, model preview, explicit approval, one-step undo and Russian controls.",
    );
  } finally {
    await browser?.close();
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
