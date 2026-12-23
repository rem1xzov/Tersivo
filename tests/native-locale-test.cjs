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
      // Drive the real native menu event after the renderer is listening. Verify
      // it opens general preferences without exposing model credentials.
      await app.evaluate(({ Menu }) => {
        const item =
          Menu.getApplicationMenu()?.getMenuItemById("editor-preferences");
        if (!item) throw Error("Preferences command missing");
        item.click();
      });
      await page.locator("#preferences[open]").waitFor();
      assert.equal(await page.locator("#settings[open]").count(), 0);
      await page.selectOption("#language", locale);
      await page.keyboard.press("Escape");
      await page.evaluate(() => window.call("open")); // sent after language IPC
      const found = await app.evaluate(({ Menu }) => ({
        menu: Menu.getApplicationMenu()?.items[0]?.label,
        preferences:
          Menu.getApplicationMenu()?.getMenuItemById("editor-preferences")
            ?.label,
        title: globalThis.tersivoLastOpen?.title,
        button: globalThis.tersivoLastOpen?.buttonLabel,
      }));
      assert.deepEqual(found, {
        menu,
        preferences: locale === "ru" ? "Настройки…" : "Preferences…",
        title: open,
        button,
      });
    }
  } finally {
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialogSync = globalThis.tersivoOriginalOpen;
      delete globalThis.tersivoOriginalOpen;
      delete globalThis.tersivoLastOpen;
    });
  }
};
