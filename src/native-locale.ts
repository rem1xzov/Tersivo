import { Menu } from "electron";
import { t } from "./i18n";

// Electron's default menu follows the OS, not the editor preference. Keep
// standard native role shortcuts and handlers while supplying our own labels.
export function updateNativeMenu(openPreferences: () => void) {
  const role = (
    role: Electron.MenuItemConstructorOptions["role"],
    key: string,
  ) => ({ role, label: t(key) });
  const separator = { type: "separator" as const };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: t("File"),
        submenu: [role("close", "Close"), role("quit", "Quit")],
      },
      {
        label: t("Edit"),
        submenu: [
          role("undo", "Undo"),
          role("redo", "Redo"),
          separator,
          role("cut", "Cut"),
          role("copy", "Copy"),
          role("paste", "Paste"),
          role("delete", "Delete"),
          role("selectAll", "Select all"),
          separator,
          {
            id: "editor-preferences",
            label: t("Preferences…"),
            accelerator: "CommandOrControl+,",
            click: openPreferences,
          },
        ],
      },
      {
        label: t("View"),
        submenu: [
          role("reload", "Reload"),
          role("forceReload", "Force reload"),
          role("toggleDevTools", "Developer tools"),
          separator,
          role("resetZoom", "Actual size"),
          role("zoomIn", "Zoom in"),
          role("zoomOut", "Zoom out"),
          separator,
          role("togglefullscreen", "Toggle full screen"),
        ],
      },
      {
        label: t("Window"),
        submenu: [role("minimize", "Minimize"), role("close", "Close")],
      },
    ]),
  );
}
