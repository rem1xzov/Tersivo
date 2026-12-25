require("node:fs").mkdirSync("test-artifacts", {recursive: true});
// Run against a real local OpenAI-compatible Qwen server.
const { _electron } = require("playwright");
const fs = require("fs"),
  path = require("path");
const profile = fs.mkdtempSync(
  path.join(require("os").tmpdir(), "Tersivo-demo-"),
);
async function demo() {
  const args = ["--user-data-dir=" + profile];
  const app = await _electron.launch(
    process.env.TERSIVO_EXE
      ? { executablePath: process.env.TERSIVO_EXE, args }
      : { args: [...args, "."] },
  );
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("#tree button", { timeout: 10000 });
    await page.click("#agentDockTab");
    await page.click("#current");
    await page.selectOption("#provider", "Custom");
    await page.fill("#url", "http://127.0.0.1:18849/v1/chat/completions");
    await page.fill("#model", "Qwen2.5-1.5B");
    await page.click("#connect");
    await page.selectOption("#task", "starter");
    await page.fill(
      "#prompt",
      process.env.REQUEST ||
        "Сделай игру «Орбита». Собери 6 золотых сфер по кругу, избегай двух ловушек. Ответь кратко по-русски.",
    );
    await page.click("#ask");
    await page.waitForTimeout(300);
    await page.locator("#agent").screenshot({ path: "test-artifacts/waiting.png" });
    await page.waitForFunction(
      () => !document.querySelector("#ask").disabled,
      null,
      { timeout: 95000 },
    );
    console.log(await page.textContent("#reply"));
    if (!(await page.isVisible("#apply"))) throw Error("Missing plan");
    await page.locator("#agent").screenshot({ path: "test-artifacts/answer.png" });
    await page.click("#apply");
    await page.waitForTimeout(500);
    const state = await page.evaluate(() => call("state"));
    console.log(state.objects.map((o) => [o.kind, o.name, o.role]));
    if (!state.objects.some((o) => o.role === "Player"))
      throw Error("No player");
    await app.evaluate(
      ({ dialog }, f) => (dialog.showSaveDialogSync = () => f),
      path.resolve("dist/Orbit.tersivo"),
    );
    await page.click("#save");
    await page.click("#play");
    await page.waitForTimeout(900);
    const s = await page.evaluate(() => call("state"));
    if (!s.playing || !s.game.total) throw Error(JSON.stringify(s.errors));
    await page.screenshot({ path: "test-artifacts/agent-game.png" });
    await page.click("#stop");
    await app.evaluate(
      ({ dialog }, f) => (dialog.showOpenDialogSync = () => [f]),
      path.resolve("dist"),
    );
    for (const kind of ["web", "win"]) {
      const r = await page.evaluate((a) => call("export", a), kind);
      if (!r.entry) throw Error(r.error);
      console.log("export", kind, r.dir);
    }
    await page.click("#undo");
    if ((await page.evaluate(() => call("state"))).count !== 4)
      throw Error("Undo failed");
  } finally {
    await app.close();
  }
}
demo().catch((e) => {
  console.error(e);
  process.exit(1);
});
