import {
  createElement as icon,
  Search,
  Boxes,
  SlidersHorizontal,
  Folder,
  FolderOpen,
  Grid2X2,
  List,
  Box,
  Settings2,
  Bot,
} from "lucide";
import { localizeStatic, onLanguageChange, t } from "./i18n";
import "./workspace-shell.css";
import "./chat.css";
import "./workspace-theme.css";
const $ = (id: string) => document.getElementById(id) as any;
const tabs = {
  project: "libraryTab",
  console: "consoleTab",
  agent: "agentDockTab",
  profiler: "profilerTab",
} as const;
let current: keyof typeof tabs = "project",
  folder = "all",
  initialized = false;
const glyphs = {
  search: Search,
  folder: Folder,
  folderOpen: FolderOpen,
  grid: Grid2X2,
  list: List,
  hierarchy: Boxes,
  inspector: SlidersHorizontal,
  scene: Box,
  agent: Bot,
};
const commands = {
  File: [
    ["New project", "new"],
    ["Open project", "open"],
    ["Save project", "save", "Ctrl+S"],
    ["Export game", "exportGame"],
  ],
  Edit: [
    ["Undo", "undo", "Ctrl+Z"],
    ["Redo", "redo", "Ctrl+Y"],
    ["Settings", "openPreferences", "Ctrl+,"],
  ],
  Assets: [
    ["Project assets", "libraryTab"],
    ["Import GLB / GLTF", "import"],
    ["World generator", "worldGeneratorOpen"],
    ["Asset library", "studioKitOpen"],
  ],
  Window: [
    ["Project", "libraryTab"],
    ["Console", "consoleTab"],
    ["Profiler", "profilerTab"],
    ["Scene agent", "agentDockTab"],
    ["Connect MCP", "mcp"],
  ],
};
function openDock(next: keyof typeof tabs) {
  current = next;
  for (const [key, tab] of Object.entries(tabs)) {
    const active = key === next;
    $(tab).classList.toggle("selected", active);
    $(tab).setAttribute("aria-selected", String(active));
    $(tab).tabIndex = active ? 0 : -1;
  }
  document.body.dataset.dock = next;
  $("projectAssets").hidden =
    $("library").hidden =
    $("assetHelp").hidden =
      next !== "project";
  $("profilerPanel").hidden = next !== "profiler";
  document.dispatchEvent(new CustomEvent("tersivo:profiler-dock",{detail:next==="profiler"}));
  $("log").hidden = next !== "console";
  $("agent").hidden = next !== "agent";
  if(next==="agent")document.dispatchEvent(new Event("tersivo:agent-dock"));
  if (next !== "agent") $("expandAgent").setAttribute("aria-pressed", "false");
}
function menuBar() {
  const bar = $("editorMenu");
  const close = () => {
    for (const menu of bar.children) menu.open = false;
  };
  for (const [title, values] of Object.entries(commands)) {
    const wrap = document.createElement("details"),
      button = document.createElement("summary"),
      pop = document.createElement("div");
    button.textContent = title;
    button.id = "menu-" + title.toLowerCase();
    wrap.append(button, pop);
    bar.append(wrap);
    for (const [label, key, shortcut] of values) {
      const row = document.createElement("button");
      row.type = "button";
      row.dataset.command = key;
      const text = document.createElement("span");
      text.textContent = label;
      row.append(text);
      if (shortcut) {
        const small = document.createElement("small");
        small.textContent = shortcut;
        row.append(small);
      }
      row.onclick = () => {
        const target = $(key);
        if (!target || target.disabled) return;
        close();
        button.focus();
        target.click();
      };
      pop.append(row);
    }
    wrap.ontoggle = () => {
      if (!wrap.open) return;
      for (const m of bar.children) if (m !== wrap) m.open = false;
      for (const r of pop.querySelectorAll("button")) {
        const target = $(r.dataset.command);
        r.disabled = !target || target.disabled;
      }
    };
  }
  bar.addEventListener("keydown", (e) => {
    const details = e.target.closest("details"),
      summ = details?.querySelector("summary");
    if (!details) return;
    if (e.key === "Escape") {
      close();
      summ.focus();
      e.preventDefault();
      return;
    }
    if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key))
      e.preventDefault();
    else return;
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      const menus = [...bar.children],
        step = e.key === "ArrowRight" ? 1 : -1,
        which =
          menus[(menus.indexOf(details) + step + menus.length) % menus.length];
      close();
      which.querySelector("summary").focus();
      which.open = true;
      return;
    }
    if (!details.open) details.open = true;
    const items = [...details.querySelectorAll("div button")].filter(
      (b) => $(b.dataset.command) && !$(b.dataset.command).disabled,
    );
    const index = items.indexOf(e.target);
    (index < 0
      ? e.key === "ArrowDown"
        ? items[0]
        : items.at(-1)
      : items[
          (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
            items.length
        ]
    )?.focus();
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!bar.contains(e.target)) close();
    },
    true,
  );
  bar.addEventListener("focusout", (e) => {
    if (e.relatedTarget && !bar.contains(e.relatedTarget)) close();
  });
}
export function updateAssets() {
  if (!initialized) return;
  const q = $("assetFilter").value.trim().toLocaleLowerCase(),
    items = [...$("library").children];
  for (const button of items) {
    const group =
      button.id === "studioKitOpen"
        ? "models"
        : button.dataset.assetType || "primitives";
    button.hidden =
      (folder !== "all" && folder !== group) ||
      (q &&
        !(button.title + " " + button.textContent)
          .toLocaleLowerCase()
          .includes(q));
  }
  const title = {
    all: "Assets",
    primitives: "Primitives",
    models: "Models",
    textures: "Textures",
  }[folder];
  $("assetPath").textContent =
    folder === "all" ? t("Assets") : t("Assets") + "  /  " + t(title);
  $("noAssets").textContent = t(q ? "No matching assets" : "Empty folder");
  $("noAssets").hidden = items.some((b) => !b.hidden);
}
export function filterHierarchy() {
  if (!initialized) return;
  const q = $("hierarchyFilter").value.trim().toLocaleLowerCase();
  for (const button of $("tree").children)
    button.hidden = q && !button.textContent.toLocaleLowerCase().includes(q);
}
export function workspaceState(playing, selectedName) {
  if (!initialized) return;
  const mode = t(playing ? "Play mode" : "Edit mode");
  if ($("workspaceState").textContent !== mode)
    $("workspaceState").textContent = mode;
  const tab = t(playing ? "Game" : "Scene");
  if ($("viewportTabLabel").textContent !== tab)
    $("viewportTabLabel").textContent = tab;
  document.body.classList.toggle("in-play", playing);
  if ($("statusSelection").textContent !== selectedName)
    $("statusSelection").textContent = selectedName || "";
}
export function installWorkspace() {
  if (initialized) return;
  initialized = true;
  const dock = $("bottomDock");
  dock.append($("agent"));
  $("agent").setAttribute("role", "tabpanel");
  $("agent").setAttribute("aria-labelledby", "agentDockTab");
  for (const [name, id] of Object.entries(tabs)) {
    $(id).onclick = () => openDock(name as keyof typeof tabs);
    $(id).onkeydown = (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const names = Object.keys(tabs),
        next = names[
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? names.length-1
              : (names.indexOf(name) + (e.key === "ArrowRight" ? 1 : -1) + names.length) %
                names.length
        ] as keyof typeof tabs;
      openDock(next);
      $(tabs[next]).focus();
    };
  }
  openDock("project");
  menuBar();
  for (const el of document.querySelectorAll("[data-symbol]"))
    el.replaceChildren(icon(glyphs[el.dataset.symbol]));
  $("showAgent").onclick = () => openDock("agent");
  $("showAgent").prepend(icon(Bot));
  $("agentDockTab").prepend(icon(Bot));
  $("openPreferences").prepend(icon(Settings2));
  for (const b of document.querySelectorAll("[data-folder]"))
    b.onclick = () => {
      folder = b.dataset.folder;
      for (const other of document.querySelectorAll("[data-folder]"))
        other.setAttribute("aria-pressed", String(other === b));
      updateAssets();
    };
  for (const id of ["assetGrid", "assetList"])
    $(id).onclick = () => {
      const list = id === "assetList";
      $("library").classList.toggle("list-view", list);
      $("assetGrid").setAttribute("aria-pressed", String(!list));
      $("assetList").setAttribute("aria-pressed", String(list));
    };
  $("hierarchyFilter").oninput = filterHierarchy;
  $("assetFilter").oninput = updateAssets;
  updateAssets();
  $("objectAsk").addEventListener("click", () => openDock("agent"), true);
  // Text fields can match :focus-visible after a mouse click in Chromium. Keep pointer
  // focus quiet but never remove a visible indicator for keyboard navigation.
  document.addEventListener(
    "pointerdown",
    () => (document.documentElement.dataset.input = "pointer"),
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab" || e.key.startsWith("Arrow"))
        document.documentElement.dataset.input = "keyboard";
    },
    true,
  );
  localizeStatic($("workspaceHeader"));
  localizeStatic(dock);
  localizeStatic($("hierarchyFilter"));
  onLanguageChange(() => {
    updateAssets();
    filterHierarchy();
  });
}
