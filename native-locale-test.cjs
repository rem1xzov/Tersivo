// Exercise the installed editor's language switch and actual Electron application
// menu. Capture the options sent into the native file chooser without opening
// a modal on CI; OS-owned navigation controls follow the system locale.
const assert = require("node:assert/strict");
module.exports = async function nativeLocaleTest(app, page) {
  await app.evaluate(({ dialog }) => {
    globalThis.tersivoOriginalOpen = dialog.showOpenDialogSync;
    dialog.showOpenDialogSync = (_, opts) => {
      globalThis.tersivoLastOpen = opts;
      return undefined;
    };
  });
  try {
    for (const [locale, menu, open, button] of [
      ["ru", "Файл", "Открыть проект", "Открыть"],
      ["en", "File", "Open project", "Open"],
    ]) {
      await page.click("#current");
      await page.selectOption("#language", locale);
      await page.keyboard.press("Escape");
      await page.evaluate(() => window.call("open")); // sent after language IPC
      const found = await app.evaluate(({ Menu }) => ({
        menu: Menu.getApplicationMenu()?.items[0]?.label,
        title: globalThis.tersivoLastOpen?.title,
        button: globalThis.tersivoLastOpen?.buttonLabel,
      }));
      assert.deepEqual(found, { menu, title: open, button });
    }
  } finally {
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialogSync = globalThis.tersivoOriginalOpen;
      delete globalThis.tersivoOriginalOpen;
      delete globalThis.tersivoLastOpen;
    });
  }
};
