// No editor server, user profile, or model connection required. Tests the actual
// inspector bundle in Chromium, stubbing only the renderer → main IPC boundary.
const { chromium } = require("playwright");
const es = require("esbuild");
const assert = require("node:assert/strict");
async function run() {
  const bundle = es.buildSync({
    stdin: {
      contents:
        'import {syncTriggerPanel as raw} from "./trigger-panel";import {syncSelection} from "./selection-ui";function syncTriggerPanel(row,playing){syncSelection({campaign:{id:"project",current:"test"},objects:row?[row]:[],playing},row?.id??null,1);raw(row,playing);}import {setLanguage} from "./i18n";Object.assign(window,{syncTriggerPanel,setLanguage})',
      resolveDir: __dirname,
    },
    bundle: true,
    write: false,
    platform: "browser",
  }).outputFiles[0].text;
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
  });
  try {
    const page = await browser.newPage();
    await page.setContent('<section id="extra"></section>');
    await page.evaluate(() => {
      window.ops = [];
      window.call = async (op, payload) => {
        window.ops.push({ op, payload });
        return {};
      };
    });
    await page.addScriptTag({ content: bundle });
    const row = {
      id: 8,
      kind: "Cube",
      role: "None",
      body: "Off",
      trigger: { when: "enter", radius: 1, set: "power_on" },
    };
    await page.evaluate((o) => window.syncTriggerPanel(o, false), row);
    const form = page.locator("#trigger-panel form");
    await form.locator(".resources summary").click();
    const input = (k) => form.locator('[name="' + k + '"]');
    await input("resKey").fill("energy");
    await input("resAdd").fill("2");
    await input("resLabel").fill("Сила");
    await input("resClock").fill("Power");
    await input("resSeconds").fill("20");
    await form.locator('[type="submit"]').click();
    const applied = await page.evaluate(() => window.ops.at(-1));
    assert.deepEqual(applied.payload.patch.trigger.meter, {
      key: "energy",
      label: "Сила",
      add: 2,
    });
    assert.deepEqual(applied.payload.patch.trigger.clock, {
      label: "Power",
      seconds: 20,
    });
    const door = page.locator("#door-panel");
    await door.locator("summary").click();
    await door.locator('[name="flag"]').fill("power_on");
    await door.locator('[type="submit"]').click();
    assert.deepEqual(await page.evaluate(() => window.ops.at(-1)), {
      op: "selectionSet",
      payload: { target:{projectId:"project",sceneId:"test",objectId:8,revision:1},patch:{body: "Static", door: { flag: "power_on" }} },
    });
    await page.evaluate(() => window.setLanguage("ru"));
    assert.equal(await door.locator("summary").innerText(), "Дверь");
    assert.equal(await door.locator("output").innerText(), "Дверь настроена");
    assert.equal(await input("resLabel").inputValue(), "Сила");
    await page.evaluate(
      (o) =>
        window.syncTriggerPanel(
          { ...o, body: "Static", door: { flag: "power_on" } },
          false,
        ),
      row,
    );
    await door.locator('[type="button"]').click();
    assert.equal(
      await page.evaluate(() => window.ops.at(-1).payload.patch.door),
      null,
    );
    await page.evaluate((o) => window.syncTriggerPanel(o, true), row);
    assert(await door.locator('[type="submit"]').isDisabled());
    assert(await form.locator('[type="submit"]').isDisabled());
    console.log(
      "PASS: actual components inspector submits counter/timer, sets and removes static door, retranslates result, preserves authored text, disables edits during Play.",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
