// Runs in the installed local editor against the bundled stdio MCP. No network,
// model, exact FPS threshold, or simulated timings. Keygate remains unmodified.
const assert = require("node:assert/strict");
module.exports = async function verifyInstalledProfiler(page, tool) {
  assert.equal((await tool("runtime_profile", {})).phase, "off");
  await page.locator("#profilerTab").click();
  await page.locator("#profilerRecord").click();
  const deadline = Date.now() + 30000;
  let r;
  do {
    r = await tool("runtime_profile", {});
    if (
      r.phase === "recording" &&
      r.viewport.frames >= 2 &&
      r.simulation.steps >= 2
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  } while (Date.now() < deadline);
  assert.equal(r.phase, "recording", JSON.stringify(r));
  assert(r.viewport.fps > 0, JSON.stringify(r));
  assert(r.simulation.steps >= 2);
  assert(r.simulation.physicsMs.mean >= 0);
  assert(r.editorMainMemory.rssBytes > 0);
  assert(r.systemMemory.totalBytes > 0);
  await page.locator("#profilerRecord").click();
  await page.waitForFunction(
    () => window.call("runtime_profile").then((r) => r.phase === "stopped"),
    null,
    { timeout: 10000 },
  );
  await page.locator("#profilerShare").click();
  await page.waitForFunction(
    () => document.querySelector("#prompt").value.includes('"phase":"stopped"'),
    null,
    { timeout: 10000 },
  );
  assert.equal(
    await page.locator("#agentDockTab").getAttribute("aria-selected"),
    "true",
  );
  await page.locator("#prompt").fill("");
  await page.locator("#libraryTab").click();
};
