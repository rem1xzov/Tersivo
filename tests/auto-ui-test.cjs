// Exercise the bundled production renderer. Only the local IPC transport below
// is a fixture: controlled phase boundaries make short-lived states testable.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { chromium } = require("playwright");
const root = require("node:path").resolve(__dirname, ".."),
  assetTypes = {
    "/index.html": "text/html",
    "/out/view.css": "text/css",
    "/out/view.js": "text/javascript",
    "/out/logo.png": "image/png",
  };
async function scenario(browser, lang, width, height) {
  const page = await browser.newPage({
    locale: lang,
    viewport: { width, height },
    reducedMotion: lang.startsWith("ru") ? "reduce" : "no-preference",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("http://auto.test/**", (r) => {
    const f = new URL(r.request().url()).pathname;
    return assetTypes[f]
      ? r.fulfill({
          contentType: assetTypes[f],
          body: fs.readFileSync(path.join(root, f.slice(1))),
        })
      : r.fulfill({ status: 404 });
  });
  await page.addInitScript(() => {
    const initial = { phase: "idle", id: null },
      snapshot = {
        objects: [],
        assets: [],
        errors: [],
        collisions: [],
        project: "Test",
        native: true,
        platform: "linux",
        dirty: false,
        playing: false,
        count: 0,
        undo: false,
        redo: false,
        frame: 0,
        game: null,
      };
    window.polls = 0;
    window.requests = [];
    window.ctrl = { ...initial };
    const run = () => structuredClone(window.ctrl);
    window.call = async (op, a) => {
      if (op === "viewState")
        return a === "rev"
          ? { token: "rev", unchanged: true }
          : { token: "rev", revision: 1, snapshot: structuredClone(snapshot) };
      if (op === "state") return structuredClone(snapshot);
      if (op === "key") return { saved: false };
      if (op === "report") throw Error(String(a));
      if (op === "autoStatus") {
        window.polls++;
        return run();
      }
      if (op === "autoPlan") {
        window.requests.push({ op, a });
        window.ctrl = {
          id: "id-1",
          revision: 8,
          phase: "planning",
          events: [
            {
              seq: 1,
              phase: "planning",
              detail: "Requesting a scoped plan from the selected provider.",
            },
          ],
          provider: {
            model: "Qwen fixture",
            host: "localhost",
            format: "Chat",
            local: true,
          },
          usage: {
            calls: 1,
            reportedCalls: 0,
            inputTokens: 0,
            outputTokens: 0,
          },
          limits: { calls: 3, actions: 25, outputTotal: 5400 },
          actionsUsed: 0,
        };
        return run();
      }
      if (op === "autoApprove") {
        window.requests.push({ op, a });
        window.ctrl.phase = "testing";
        window.ctrl.stage={index:1,total:2,label:"A <foo>",kind:"build"};
        window.ctrl.scenarios=[{index:1,label:"Win <foo>",report:{complete:true,passed:true,result:"win"}},{index:2,label:"Right loses",report:null}];
        window.ctrl.report={complete:false,passed:null,scenarios:window.ctrl.scenarios};
        window.ctrl.events.push({
          seq: 2,
          phase: "testing",
          detail: "Running the original approved inputs and assertions.",
        });
        return run();
      }
      if (op === "autoStop") {
        window.requests.push({ op, a });
        window.ctrl.phase = "stopped";
        window.ctrl.committed = false;
        window.ctrl.events.push({
          seq: 3,
          phase: "stopped",
          detail: "Stopped. No live changes were committed.",
        });
        return run();
      }
      return {};
    };
  });
  await page.goto("http://auto.test/index.html");
  await page.waitForFunction(() =>
    document.querySelector("#project").textContent.includes("Test"),
  );
  assert.equal(
    await page.evaluate(() => window.polls),
    0,
    "external editor work cannot start auto activity",
  );
  await page.click("#agentDockTab");
  await page.selectOption("#task", "auto");
  await page.click("#composerMore summary");
  await page.check("#allowScript");
  await page.click("#composerMore summary");
  await page.fill("#prompt", "Make one collectible and test it.");
  await page.click("#ask");
  await page.waitForFunction(
    () => document.querySelector("#agent").dataset.runPhase === "planning",
  );
  assert.equal(
    await page.locator("#runStatus").getAttribute("data-motion"),
    "working",
  );
  assert.equal(await page.evaluate(()=>window.requests.find(q=>q.op==="autoPlan").a.scriptAuthoring),true);
  assert.equal(await page.locator("#allowScript").isChecked(),false);
  const anim = await page
    .locator("#runLabel")
    .evaluate((e) => getComputedStyle(e).animationName);
  assert.equal(anim, lang.startsWith("ru") ? "none" : "working-sweep");
  assert.equal(await page.locator("#runEvents li").count(), 1);
  await page.evaluate(() => {
    window.ctrl.phase = "review";
    window.ctrl.proposal = {
      message: "Plan <tag> literally",
      actions: [{ op: "create", kind: "Sphere" }],
      scope: { createKinds: ["Sphere"], deleteIds: [], editable: [] },
      tests: [
        {label:"Win <foo>",steps:[{keys:["KeyD"],frames:45}],expect:{minScore:1,result:"win"}},
        {label:"Right loses",steps:[{keys:["KeyA"],frames:30}],expect:{result:"lose"}},
      ],
      stages: [
        {label:"A <foo>",actions:[{op:"create",kind:"Sphere"}],test:{steps:[{keys:[],frames:1}],expect:{objectAt:{name:"A",p:[0,0,0],tolerance:.1}}}},
        {label:"B",actions:[{op:"create",kind:"Sphere"}]},
      ],
    };
  });
  await page.waitForSelector("#runApprove");
  assert.equal(
    await page.locator("#runStatus").getAttribute("data-motion"),
    "still",
  );
  assert.equal(
    await page.locator("#runMessage").textContent(),
    "Plan <tag> literally",
  );
  await page.locator("#runReview details:nth-of-type(2) summary").click();
  assert.match(await page.locator("#runTest").textContent(), /minScore/);
  assert.match(await page.locator("#runTest").textContent(), /checkpoints/);
  assert.match(await page.locator("#runTest").textContent(), /Win <foo>/);
  assert.match(await page.locator("#runGoal").textContent(), /76/);
  assert.match(await page.locator("#runGoal").textContent(), lang.startsWith("ru")?/Независимых сценариев: 2/:/Independent scenarios: 2/);
  assert.match(await page.locator("#runActions").textContent(), /A <foo>/);
  assert.equal(await page.locator("#runActions foo").count(),0);
  for (const id of ["runApprove", "runStop"]) {
    const b = await page.locator("#" + id).boundingBox();
    assert(b && b.y >= 0 && b.y + b.height <= height && b.x + b.width <= width);
  }
  const idle = await page.evaluate(() => window.polls);
  await page.waitForTimeout(460);
  assert.equal(
    await page.evaluate(() => window.polls),
    idle,
    "unnecessary polling while reviewing",
  );
  // Ask the production renderer to display a different review snapshot; a
  // stopped poll must not hide edits to tests, even when a test becomes a suite.
  await page.evaluate(()=>{
    const c=window.ctrl; delete c.proposal.stages;
    c.proposal.testCorrection={original:{steps:[{keys:[],frames:1}],expect:{hp:{min:1}}},details:["The draft checked HP, but neither scene has RPG health. Review its removal; reject if health is required."]};
    c.limits={...c.limits,calls:5,workCalls:3,contextQueries:2,outputTotal:9000};
    c.contextQueriesUsed=1;c.usage.calls=2;
    c.proposal.geometryCorrections=[{actionIndex:1,from:[10,.5,0],to:[4,.5,0]},{actionIndex:2,from:[0,.5,-10],to:[4,.5,-4]}];
    c.preflight=[{stage:1,scenario:1,label:"Right wins",phase:"final",complete:true,passed:true,result:"win",failures:[],trace:[]}];
    document.querySelector("#runRefresh").click();
  });
  await page.waitForFunction(()=>document.querySelector("#runTest").textContent.includes('"hp"'));
  const comparison=await page.locator("#runTest").textContent();
  const halves=comparison.split(lang.startsWith("ru")?"Предложенный тест:\n":"Proposed test:\n");
  assert.equal(halves.length,2);assert.match(halves[0],/"hp"/);
  assert.deepEqual(JSON.parse(halves[1]).map(s=>s.label),["Win <foo>","Right loses"]);
  assert.doesNotMatch(halves[1],/"hp"/);
  assert.match(await page.locator("#runConsent").textContent(),lang.startsWith("ru")?/Если здоровье требуется, отклоните/:/reject if health is required/);
  assert.match(await page.locator("#runConsent").textContent(),lang.startsWith("ru")?/до 2 запросов плана.*до 1 запросов описания/:/up to 2 further plan\/repair requests and 1 read-only lookups/);
  assert.match(await page.locator("#runMeta").textContent(),lang.startsWith("ru")?/Запросы описания сцены: 1\/2/:/Scene lookups: 1\/2/);
  assert.match(await page.locator("#runConsent").textContent(), /\[10,0\.5,0\].*\[4,0\.5,0\]/);
  assert.match(await page.locator("#runMeta").textContent(),lang.startsWith("ru")?/Предварительные проверки: 1\/1/:/Preflight checks: 1\/1/);
  assert.match(await page.locator("#runReport").textContent(), /"preflight"/);
  await page.click("#runApprove");
  await page.waitForFunction(
    () => document.querySelector("#agent").dataset.runPhase === "testing",
  );
  assert.match(await page.locator("#runMeta").textContent(),/1\/2: A <foo>/);
  assert.match(await page.locator("#runMeta").textContent(), /Win <foo>/);
  assert.match(await page.locator("#runMeta").textContent(), lang.startsWith("ru")?/Right loses — Не проверен/:/Right loses — Not tested/);
  assert.match(await page.locator("#runReport").textContent(), /"passed": null/);
  assert.equal(await page.locator("#runMeta foo").count(),0);
  assert.deepEqual(
    await page.evaluate(
      () => window.requests.find((r) => r.op === "autoApprove").a,
    ),
    { id: "id-1", revision: 8 },
  );
  await page.click("#runStop");
  await page.waitForFunction(
    () => document.querySelector("#agent").dataset.runPhase === "stopped",
  );
  assert.match(
    await page.locator("#runMeta").textContent(),
    lang.startsWith("ru") ? /сцена не изменена/ : /Live scene unchanged/,
  );
  assert.equal(await page.locator("#runEvents li").count(), 3);
  assert.equal(await page.locator("#task").isDisabled(), false);
  await page.selectOption("#task", "edit");
  assert.equal(await page.locator("#agentRun").isVisible(), false);
  assert.deepEqual(errors, []);
  await page.close();
  console.log("PASS built-in agent UI", lang, width + "×" + height);
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    await scenario(browser, "en-US", 1440, 900);
    await scenario(browser, "ru-RU", 940, 600);
    await require("./classic-chat-controls.cjs")(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
