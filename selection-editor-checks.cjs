// Runs against the actual bundled editor/Three.js viewport, with only IPC faked.
const assert = require("node:assert/strict");
module.exports = async function check(page, switchLanguage) {
  const tree = page.locator("#tree button");
  const calls = (op) =>
    page.evaluate((op) => window.selCalls.filter((x) => x.op === op), op);
  const waitName = (s) =>
    page.waitForFunction(
      (s) => document.getElementById("selectionName").textContent.includes(s),
      s,
    );
  const change = (selector, value) =>
    page.locator(selector).evaluate((el, v) => {
      el.focus();
      el.value = v;
      el.dispatchEvent(new Event("change", { bubbles: true }));
      el.blur();
    }, value);
  const rev = async () => await page.evaluate(() => window.selRev());
  await page.waitForFunction(
    () => document.querySelector("#selectionClear").disabled,
  );
  await tree.nth(1).click();
  await waitName("Room A / Cube");
  await page.click("#objectAsk");
  assert.equal(await page.inputValue("#task"), "selected");
  await page.fill("#prompt", "Put a curtain on this window");
  await tree.first().click();
  await page.waitForFunction(
    () => !document.querySelector("#selectionRebind").hidden,
  );
  assert.match(
    await page.locator("#selectionNotice").innerText(),
    /Selection changed/,
  );
  const before = await calls("ask");
  await page.click("#ask");
  assert.equal(
    (await calls("ask")).length,
    before.length,
    "no silent retarget on a pending draft",
  );
  await tree.nth(1).click();
  await waitName("Room A / Cube");
  // Manual transform must update the real identity/revision used for this request.
  await change("#p0", "4");
  await page.waitForFunction(() =>
    document.querySelector("#selectionMeta").textContent.includes("4, 0.5, 0"),
  );
  const writes = await calls("selectionSet");
  assert.deepEqual(writes.at(-1).payload.patch, { p: [4, 0.5, 0] });
  await page.click("#ask");
  await page.waitForFunction(() => !document.querySelector("#apply").hidden);
  const asked = (await calls("ask")).at(-1).payload;
  assert.deepEqual(asked.target, {
    projectId: "00000000-0000-4000-8000-000000000001",
    sceneId: "room-a",
    objectId: 2,
    revision: await rev(),
  });
  assert.equal(asked.design, false);
  await page.click("#apply");
  assert.deepEqual((await calls("apply")).at(-1).payload, {
    reviewId: "fixture-review",
  });
  // Pending scoped plan gets invalidated by revision, not just ID.
  await page.fill("#prompt", "Color the selected window white");
  await page.click("#ask");
  await page.waitForFunction(() => !document.querySelector("#apply").hidden);
  await page.evaluate(() => window.bumpSelectionFixture());
  await page.waitForFunction(() => document.querySelector("#apply").hidden);
  assert.match(await page.locator("#reply").innerText(), /Object changed/);
  // A stale script edit cannot write to object #2 of the next scene.
  await page.click("#editScript");
  await page.fill("#source", "self.r[1] += dt;");
  await page.evaluate(() => window.switchSelectionScene());
  await page.waitForFunction(
    () => document.querySelector("#selectionClear").disabled,
  );
  await page.click("#saveScript");
  assert.match(
    await page.locator("#scriptError").innerText(),
    /no longer current/,
  );
  assert.equal((await calls("validateScript")).length, 0);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#extra").isVisible(), false);
  await tree.nth(1).click();
  await waitName("Room B / Cube");
  await page.fill("#prompt", "Change this object");
  await page.click("#selectionClear");
  assert.match(
    await page.locator("#selectionName").innerText(),
    /Choose an object/,
  );
  await tree.first().click();
  await page.click("#selectionRebind");
  await page.click("#ask");
  await page.waitForFunction(() => !document.querySelector("#apply").hidden);
  assert.equal((await calls("ask")).at(-1).payload.target.objectId, 1);
  await switchLanguage("ru");
  assert.match(
    await page.locator("#selectionName").innerText(),
    /Выбрано: Room B/,
  );
  assert.equal(
    await page.locator("#objectAsk").innerText(),
    "Задать вопрос об объекте",
  );
  assert.equal(
    await page.locator("#selectionClear").getAttribute("aria-label"),
    "Снять выделение",
  );
  // Save human-written code with the same scope as an explicit selection.
  await page.click("#editScript");
  await page.fill("#source", "self.r[1] += dt;");
  await page.click("#saveScript");
  await page.waitForFunction(() => !document.querySelector("#code").open);
  const checked = (await calls("validateScript")).at(-1).payload,
    written = (await calls("selectionSet")).at(-1).payload;
  assert.deepEqual(checked.target, written.target);
  assert.equal(written.patch.script, "self.r[1] += dt;");
  await switchLanguage("en");
  assert.equal(
    await page.locator("#objectAsk").innerText(),
    "Ask about this object",
  );
  await page.waitForFunction(
    () =>
      document
        .querySelector("#selectionNotice")
        ?.textContent?.includes("direct children") ||
      document.querySelector("#task").value === "selected",
  );
  await page.click("#load");
  const imp = (await calls("import")).at(-1).payload;
  assert.equal(imp.target.objectId, imp.id);
  assert.equal(imp.target.sceneId, "room-b");
  await page.click("#remove");
  const del = (await calls("delete")).at(-1).payload;
  assert.deepEqual(del.target, imp.target);
  await page.waitForFunction(
    () => document.querySelector("#selectionClear").disabled,
  );
  assert(await page.locator("#extra").isHidden());
  console.log(
    "PASS selected-object UI: exact identity/revision, manual transform + script, targeted prompt/review, no silent fallback or same-ID retarget across scenes, RU/EN.",
  );
};
