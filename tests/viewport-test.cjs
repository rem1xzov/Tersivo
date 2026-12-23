// Runs the actual bundled renderer in Chromium; replaces only Electron IPC with
// a revisioned fixture. Set CHROME_EXECUTABLE for a system Chromium binary.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROME_EXECUTABLE
      ? { executablePath: process.env.CHROME_EXECUTABLE }
      : {}),
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 800 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://tersivo.test/**", (route) => {
      const file = new URL(route.request().url()).pathname;
      if (
        ![
          "/index.html",
          "/out/view.js",
          "/out/view.css",
          "/out/logo.png",
        ].includes(file) ||
        !fs.existsSync(path.join(require("node:path").resolve(__dirname, ".."), file.slice(1)))
      )
        return route.fulfill({ status: 404, body: "" });
      return route.fulfill({
        body: fs.readFileSync(path.join(require("node:path").resolve(__dirname, ".."), file.slice(1))),
        contentType: file.endsWith(".js")
          ? "text/javascript"
          : file.endsWith(".css")
            ? "text/css"
            : file.endsWith(".png")
              ? "image/png"
              : "text/html",
      });
    });
    await page.addInitScript(() => {
      const common = {
        p: [0, 0.5, 0],
        r: [0, 0, 0],
        s: [1, 1, 1],
        role: "None",
        body: "Off",
        speed: 4,
        mass: 1,
        bounce: 0.2,
        light: "Directional",
        intensity: 2,
        script: "",
        parent: null,
      };
      const objects = [
        {
          ...common,
          id: 1,
          kind: "Floor",
          name: "Floor",
          p: [0, -0.1, 0],
          s: [9, 0.2, 9],
        },
        { ...common, id: 2, kind: "Cube", name: "Cube" },
        { ...common, id: 3, kind: "Light", name: "Sun", p: [1, 3, 2] },
      ];
      let rev = 1,
        frame = 0,
        playing = false;
      const projectId="00000000-0000-4000-8000-000000000001";let level="room-a",selection=null;
      window.selCalls=[];window.selRev=()=>rev;window.bumpSelectionFixture=()=>++rev;
      window.switchSelectionScene=()=>{level=level==="room-a"?"room-b":"room-a";selection=null;rev++;};
      window.stats = { polls: 0, full: 0, draws: 0 };
      const gl = WebGL2RenderingContext.prototype,
        clear = gl.clear;
      gl.clear = function (...args) {
        window.stats.draws++;
        return clear.apply(this, args);
      };
      window.call = async (op, a) => {
        if(["ask","apply","selectionUpdate","selectionSet","validateScript","import","delete"].includes(op))
          window.selCalls.push({op,payload:structuredClone(a)});
        if(op==="selectionUpdate"){selection=a;return {ok:true,target:a};}
        if(op==="import"||op==="delete"){
          if(!selection||a.target.objectId!==a.id||a.id!==selection.objectId||a.target.sceneId!==level||a.target.revision!==rev)return {error:"Stale fixture selection"};
          if(op==="delete"){objects.splice(objects.findIndex(o=>o.id===a.id),1);rev++;}
          return {ok:true};
        }
        if(op==="validateScript") return {ok:true};
        if(op==="selectionSet"){
          if(!selection||a.target.objectId!==selection.objectId||a.target.revision!==rev||a.target.sceneId!==level) return {error:"Stale fixture selection"};
          Object.assign(objects.find(o=>o.id===a.target.objectId),a.patch);rev++;return {ok:true};
        }
        if(op==="ask"&&a.target) return {message:"Scoped",reviewId:"fixture-review",actions:[{op:"create",kind:"Cube",parent:a.target.objectId}]};
        if (op === "ask")
          return {
            message: "Cube",
            repaired: true,
            actions: [{ op: "create", kind: "Sphere" }],
          };
        if (op === "apply" || op === "dismissPlan") return { ok: true };
        if (op === "chatState") return null; // History is exercised by agent-chat-test.
        if (op === "mcpEvidence") return { external: [] };
        if (op === "connect") {
          window.connectCalls = [...(window.connectCalls || []), a];
          if (a === "test") return { code: "bridge", count: 12 };
          if (a === "opencode")
            return {
              code: "stale",
              repair: "opencode-repair:00112233445566778899",
              message:
                "An older Tersivo bridge entry was found. Nothing changed. Use Repair to replace only this entry.",
            };
          return {
            code: "repaired",
            message:
              "Repaired the Tersivo entry. Restart your client and request scene_query to verify it.",
          };
        }
        if (op === "uiLanguage") {
          window.nativeLanguage = a;
          return { ok: true };
        }
        if (op === "key") return { saved: false };
        if (op === "report") {
          throw Error(String(a));
        }
        if (op === "viewState") {
          window.stats.polls++;
          if (playing) frame++;
          const token = rev + ":" + frame;
          if (a === token) return { token, unchanged: true };
          window.stats.full++;
          return {
            revision: rev,
            token,
            snapshot: structuredClone({
              objects,revision:rev,campaign:{id:projectId,current:level,title:"Fixture",start:"room-a",menu:false,prefabs:[],levels:[{id:"room-a",name:"Room A",next:null},{id:"room-b",name:"Room B",next:null}]},
              assets: [],
              collisions: [],
              errors: [],
              project: "Fixture",
              native: true,
              platform: "linux",
              dirty: false,
              playing,
              count: objects.length,
              undo: false,
              redo: false,
              frame,
              game: playing
                ? {
                    player: 2,
                    hidden: [],
                    result: "",
                    objective: "Find the key",
                  }
                : null,
            }),
          };
        }
        if (op === "set") {
          Object.assign(
            objects.find((o) => o.id === a.id),
            a,
          );
          rev++;
          return { ok: true };
        }
        if (op === "play" || op === "stop") {
          playing = op === "play";
          rev++;
          return { ok: true };
        }
        throw Error("Unexpected IPC op: " + op);
      };
    });
    await page.goto("http://tersivo.test/index.html");
    await page.waitForSelector("#tree button");
    await page.waitForTimeout(500);
    const a = await page.evaluate(() => ({ ...window.stats }));
    await page.waitForTimeout(800);
    const b = await page.evaluate(() => ({ ...window.stats }));
    assert(b.polls > a.polls, "idle probes stopped");
    assert.equal(b.full, a.full, "idle scene snapshots");
    assert.equal(b.draws, a.draws, "idle GL clears");
    await page.evaluate(
      () => (window.firstTreeNode = document.querySelector("#tree button")),
    );
    await page.locator("#tree button").first().click();
    await page.waitForFunction(() =>
      document.querySelector("#title").textContent.startsWith("Floor"),
    );
    assert(
      await page.evaluate(
        () => window.firstTreeNode === document.querySelector("#tree button"),
      ),
      "selection rebuilt hierarchy",
    );
    await page.evaluate(() => window.call("set", { id: 1, p: [1, -0.1, 0] }));
    await page.waitForFunction(
      () => document.getElementById("p0").value === "1",
    );
    assert(
      await page.evaluate(
        () => window.firstTreeNode === document.querySelector("#tree button"),
      ),
      "transform rebuilt hierarchy",
    );
    const viewport = await page.locator("#port").boundingBox();
    await page.mouse.move(viewport.x + 50, viewport.y + 50);
    const startDraws = await page.evaluate(() => window.stats.draws);
    await page.mouse.wheel(0, 120);
    await page.waitForFunction((n) => window.stats.draws > n, startDraws);
    await page.click("#play");
    await page.waitForFunction(() =>
      document.getElementById("hud").textContent.includes("Find the key"),
    );
    await page.click("#stop");
    await page.waitForFunction(
      () => document.getElementById("mode").textContent === "Perspective",
    );
    await page.click("#exportGame");
    assert.equal(await page.locator("#win").isVisible(), false);
    assert(await page.locator("#web").isVisible());
    await page.keyboard.press("Escape");
    const openAgentDock = async () => {
      if(await page.locator("#agentDockTab").count() && !await page.locator("#current").isVisible())
        await page.click("#agentDockTab");
    };
    const switchTo = async (choice) => {
      await page.click("#openPreferences");
      assert(await page.locator("#preferences").isVisible());
      assert.equal(await page.locator("#settings #language").count(),0);
      assert.equal(await page.locator("#preferences #secret").count(),0);
      await page.selectOption("#language", choice);
      await page.waitForFunction(
        (lang) =>
          document.documentElement.lang === lang &&
          window.nativeLanguage === lang,
        choice,
      );
      await page.keyboard.press("Escape");
    };
    await switchTo("ru");
    assert.equal(await page.locator("#save").innerText(), "Сохранить");
    assert.equal(await page.locator("#kind option:checked").innerText(), "Куб");
    assert.equal(await page.locator("#kind").inputValue(), "Cube");
    assert.match(await page.locator("#tree").innerText(), /Sun/); // author-owned name
    assert.match(await page.locator("#fields").innerText(), /Положение/);
    assert.equal(
      await page.locator("#repairOnce").locator("..").getAttribute("title"),
      "Если план не прошёл проверку, отправить модели ещё один запрос с описанием ошибки. Это расходует квоту провайдера.",
    );
    assert(await page.locator("#trigger-panel").isHidden());
    await page.click("#add-component");
    assert.match(await page.locator('#component-options [data-component="trigger"]').innerText(),/Игровой триггер/);
    await page.keyboard.press("Escape");
    assert.equal(
      await page.locator("#library button").first().innerText(),
      "Куб",
    );
    await openAgentDock();
    await page.selectOption("#task", "game");
    assert.equal(
      await page.locator("#prompt").getAttribute("placeholder"),
      "Опишите игру со сбором предметов",
    );
    await page.fill("#prompt", "Open");
    await page.click("#ask");
    await page.waitForFunction(() =>
      document.getElementById("reply").textContent.includes("повторной"),
    );
    assert.match(await page.locator("#reply").innerText(), /^Cube\n/); // raw answer, even if it matches a dictionary key
    assert.equal(await page.locator("#question").innerText(), "Open");
    assert.match(await page.locator("#summary").innerText(), /действия \(1\)/);
    await page.click("#mcp");
    assert.equal(
      await page.locator("#bridge h2").innerText(),
      "Подключить MCP",
    );
    assert.match(await page.locator("#mcpObserved").innerText(), /клиенты/);
    await page.click("#test");
    await page.waitForFunction(() =>
      document.querySelector("#snippet").textContent.includes("Самопроверка"),
    );
    assert.match(await page.locator("#snippet").innerText(), /12/);
    await page.click("#opencode");
    await page.waitForSelector("#mcpRepair:visible");
    assert.equal(
      await page.locator("#mcpRepair").innerText(),
      "Исправить запись Tersivo",
    );
    assert.deepEqual(await page.evaluate(() => window.connectCalls), [
      "test",
      "opencode",
    ]); // no automatic config writes
    await page.click("#mcpRepair");
    await page.waitForFunction(() =>
      document.querySelector("#snippet").textContent.includes("исправлена"),
    );
    assert.equal(await page.locator("#mcpRepair").isVisible(), false);
    assert.deepEqual(await page.evaluate(() => window.connectCalls), [
      "test",
      "opencode",
      "opencode-repair:00112233445566778899",
    ]);

    await page.keyboard.press("Escape");
    await page.click("#play");
    await page.waitForFunction(() =>
      document.getElementById("mode").textContent.includes("кадр"),
    );
    assert.match(await page.locator("#hud").innerText(), /Find the key/);
    await page.click("#stop");
    await switchTo("en");
    assert.equal(await page.locator("#save").innerText(), "Save");
    assert.match(await page.locator("#reply").innerText(), /^Cube\nCorrected/);
    assert.equal(await page.locator("#kind").inputValue(), "Cube");
    await switchTo("ru");
    await page.reload();
    await page.waitForSelector("#tree button");
    assert.equal(await page.locator("#save").innerText(), "Сохранить");
    assert.equal(
      await page.locator("#current").getAttribute("title"),
      "Настройки подключения",
    );
    await switchTo("en");
    await page.reload();
    await page.waitForSelector("#tree button");
    assert.equal(await page.locator("#save").innerText(), "Save");
    await page.keyboard.press("Control+,");
    assert(await page.locator("#preferences").isVisible());
    assert.match(await page.locator("#preferencesTitle").innerText(),/Editor settings/);
    await page.keyboard.press("Escape");
    await openAgentDock();
    await page.click("#current");
    assert(await page.locator("#settings").isVisible());
    assert.equal(await page.locator("#settings #updateCheck").count(),0);
    await page.keyboard.press("Escape");
    await require("./selection-editor-checks.cjs")(page,switchTo);
    assert.deepEqual(errors, []);
    console.log(
      "PASS actual editor renderer: selection, transform, orbit, play, objective HUD, stop, Linux export options. Idle probe delta:",
      {
        polls: b.polls - a.polls,
        fullSnapshots: b.full - a.full,
        glClears: b.draws - a.draws,
      },
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
