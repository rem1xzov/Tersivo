import { registerRussian, localizeStatic, t } from "./i18n";
import {
  MAX_LAYERS,
  tileLayers,
  tileMask,
  type TileLayer,
  type Tilemap,
  paintCell,
  resizeCells,
  NORTH,
  EAST,
  SOUTH,
  WEST,
} from "./tilemap";

registerRussian({
  "Tile layers": "Слои тайлов",
  "Add layer": "Добавить слой",
  "Remove layer": "Удалить слой",
  "Move layer up": "Слой выше",
  "Move layer down": "Слой ниже",
  "Layer name": "Название слоя",
  "Tile color": "Цвет тайла",
  Collides: "Коллизии",
  "Grid width": "Ширина карты",
  "Grid height": "Высота карты",
  "Resize grid": "Изменить размер",
  Brush: "Кисть",
  Erase: "Ластик",
  "Paint tiles": "Рисовать тайлы",
  Ground: "Грунт",
  "Layer {n}": "Слой {n}",
  "Width and height must be integers from 1 to 32.":
    "Ширина и высота: целые числа от 1 до 32.",
  "Drag to paint. Arrow keys move the cursor; Space paints. Apply component saves your edits.":
    "Рисуйте перетаскиванием. Стрелки перемещают курсор, пробел рисует. Кнопка «Применить компонент» сохраняет изменения.",
  "Resize from the bottom-left; shrinking crops cells.":
    "Размер меняется от нижнего левого угла; уменьшение обрезает клетки.",
});

// A self-contained, uncommitted draft bound to the selected object's guarded
// form. Pointer strokes, keyboard painting, layer edits and resize share one
// undoable commit; selecting another entity discards the old draft.
export function mountTilePainter(root: HTMLElement) {
  root.insertAdjacentHTML(
    "beforeend",
    `<section class="tile-painter">
    <label>Tile layers<select data-tool="layer"></select></label>
    <div class="tile-buttons"><button type="button" data-do="add">Add layer</button><button type="button" data-do="remove">Remove layer</button></div>
    <div class="tile-buttons"><button type="button" data-do="down">Move layer down</button><button type="button" data-do="up">Move layer up</button></div>
    <label>Layer name<input data-tool="name" maxlength="32"></label>
    <label>Tile color<input type="color" data-tool="color"></label>
    <label>Collides<input type="checkbox" data-tool="solid"></label>
    <fieldset class="tile-size" title="Resize from the bottom-left; shrinking crops cells."><label>Grid width<input type="number" min="1" max="32" data-tool="width"></label><label>Grid height<input type="number" min="1" max="32" data-tool="height"></label><button type="button" data-do="resize">Resize grid</button></fieldset>
    <div class="tile-buttons"><button type="button" data-do="brush">Brush</button><button type="button" data-do="erase">Erase</button></div>
    <canvas tabindex="0" data-tool="paint" aria-label="Paint tiles" title="Drag to paint. Arrow keys move the cursor; Space paints. Apply component saves your edits."></canvas>
    <small data-tool="status" role="status"></small></section>`,
  );
  localizeStatic(root);
  const el = <T extends HTMLElement>(key: string) =>
    root.querySelector<T>(`[data-tool="${key}"]`)!;
  const btn = (key: string) =>
    root.querySelector<HTMLButtonElement>(`[data-do="${key}"]`)!;
  const canvas = el<HTMLCanvasElement>("paint"),
    list = el<HTMLSelectElement>("layer");
  const input = (key: string) => el<HTMLInputElement>(key);
  let layers: TileLayer[] = [],
    index = 0,
    brush = true,
    cursor: [number, number] = [0, 0],
    pointer: number | null = null,
    prev: [number, number] | null = null;
  let preserveLegacy = false;
  const notify = () =>
    root.dispatchEvent(new Event("input", { bubbles: true }));
  // Token for synthetic, pointer and keyboard gestures: registering a map
  // stroke must not bypass the revision fence used by all inspector inputs.
  function draw() {
    const a = layers[index];
    if (!a) return;
    const h = a.cells.length,
      w = a.cells[0].length,
      unit = 16;
    if (canvas.width !== w * unit) canvas.width = w * unit;
    if (canvas.height !== h * unit) canvas.height = h * unit;
    const c = canvas.getContext("2d");
    if (!c) return;
    c.fillStyle = "#202528";
    c.fillRect(0, 0, w * unit, h * unit);
    const frontFirst = layers.slice().reverse();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const layer =
          a.cells[y][x] === "#"
            ? a
            : frontFirst.find((l) => l.cells[y][x] === "#");
        if (layer) {
          c.globalAlpha = layer === a ? 1 : 0.27;
          c.fillStyle = layer.color;
          const u = x * unit,
            v = y * unit;
          c.fillRect(u, v, unit, unit);
          const m = tileMask(layer.cells, x, y);
          c.fillStyle = "#ffffff55";
          if (!(m & NORTH)) c.fillRect(u, v, unit, 2);
          if (!(m & WEST)) c.fillRect(u, v, 1, unit);
          c.fillStyle = "#00000055";
          if (!(m & SOUTH)) c.fillRect(u, v + unit - 2, unit, 2);
          if (!(m & EAST)) c.fillRect(u + unit - 1, v, 1, unit);
        }
        c.globalAlpha = 1;
        c.strokeStyle = "#ffffff16";
        c.strokeRect(x * unit + 0.5, y * unit + 0.5, unit - 1, unit - 1);
      }
    if (document.activeElement === canvas) {
      c.strokeStyle = "#f1f0eb";
      c.strokeRect(
        cursor[0] * unit + 1,
        cursor[1] * unit + 1,
        unit - 2,
        unit - 2,
      );
    }
  }
  function options() {
    list.replaceChildren(
      ...layers.map(
        (l, i) => new Option(l.name || t("Layer {n}", { n: i + 1 }), String(i)),
      ),
    );
    list.value = String(index);
  }
  function sync() {
    if (!layers.length) return;
    const a = layers[index];
    options();
    input("name").value = a.name;
    input("color").value = a.color;
    input("solid").checked = a.solid;
    input("width").value = String(a.cells[0].length);
    input("height").value = String(a.cells.length);
    cursor = [
      Math.min(cursor[0], a.cells[0].length - 1),
      Math.min(cursor[1], a.cells.length - 1),
    ];
    btn("remove").disabled = layers.length === 1;
    btn("add").disabled = layers.length === MAX_LAYERS;
    btn("up").disabled = index === layers.length - 1;
    btn("down").disabled = index === 0;
    btn("brush").setAttribute("aria-pressed", String(brush));
    btn("erase").setAttribute("aria-pressed", String(!brush));
    el("status").textContent = "";
    draw();
  }
  list.onchange = () => {
    index = Number(list.value);
    sync();
  };
  for (const [key, delta] of [
    ["down", -1],
    ["up", 1],
  ] as const)
    btn(key).onclick = () => {
      if (!layers[index + delta]) return;
      notify();
      [layers[index], layers[index + delta]] = [
        layers[index + delta],
        layers[index],
      ];
      index += delta;
      preserveLegacy = false;
      sync();
    };
  btn("add").onclick = () => {
    if (layers.length >= MAX_LAYERS) return;
    notify();
    const previous = layers[index];
    layers.push({
      name: t("Layer {n}", { n: layers.length + 1 }),
      solid: false,
      color: ["#779973", "#8d86a9", "#908066", "#bf9462"][layers.length],
      cells: previous.cells.map((row) => ".".repeat(row.length)),
    });
    index = layers.length - 1;
    preserveLegacy = false;
    sync();
  };
  btn("remove").onclick = () => {
    if (layers.length <= 1) return;
    notify();
    layers.splice(index, 1);
    index = Math.min(index, layers.length - 1);
    preserveLegacy = false;
    sync();
  };
  input("name").oninput = () => {
    layers[index].name = input("name").value;
    preserveLegacy = false;
    options();
  };
  input("color").oninput = () => {
    layers[index].color = input("color").value;
    preserveLegacy = false;
    draw();
  };
  input("solid").onchange = () => {
    layers[index].solid = input("solid").checked;
    preserveLegacy = false;
    draw();
  };
  btn("resize").onclick = () => {
    const w = input("width").valueAsNumber,
      h = input("height").valueAsNumber;
    if (![w, h].every((n) => Number.isSafeInteger(n) && n >= 1 && n <= 32)) {
      el("status").textContent = t(
        "Width and height must be integers from 1 to 32.",
      );
      return;
    }
    notify();
    for (const l of layers) l.cells = resizeCells(l.cells, w, h);
    sync();
  };
  for (const [name, value] of [
    ["brush", true],
    ["erase", false],
  ] as const)
    btn(name).onclick = () => {
      brush = value;
      sync();
    };
  const point = (e: PointerEvent): [number, number] | null => {
    const b = canvas.getBoundingClientRect(),
      cells = layers[index]?.cells;
    if (
      !cells ||
      b.width <= 0 ||
      b.height <= 0 ||
      e.clientX < b.left ||
      e.clientX >= b.right ||
      e.clientY < b.top ||
      e.clientY >= b.bottom
    )
      return null;
    return [
      Math.floor(((e.clientX - b.left) * cells[0].length) / b.width),
      Math.floor(((e.clientY - b.top) * cells.length) / b.height),
    ];
  };
  function stroke(to: [number, number], from = to) {
    // Fill samples between pointer events (fast drags must not leave holes).
    const dx = to[0] - from[0],
      dy = to[1] - from[1],
      steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    let changed = false;
    for (let i = 0; i <= steps; i++) {
      const did = paintCell(
        layers[index].cells,
        from[0] + Math.round((dx * i) / steps),
        from[1] + Math.round((dy * i) / steps),
        brush,
      );
      changed ||= did;
    }
    if (changed) notify();
    cursor = to;
    draw();
  }
  const enabled = () => !root.closest("fieldset:disabled");
  canvas.onpointerdown = (e) => {
    if (!enabled() || e.button !== 0 || pointer !== null) return;
    const v = point(e);
    if (!v) return;
    e.preventDefault();
    canvas.focus();
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    prev = v;
    stroke(v);
  };
  canvas.onpointermove = (e) => {
    if (pointer !== e.pointerId || !enabled()) return;
    const v = point(e);
    if (v) stroke(v, prev ?? v);
    prev = v;
  };
  canvas.onlostpointercapture =
    canvas.onpointerup =
    canvas.onpointercancel =
      () => {
        pointer = null;
        prev = null;
      };
  canvas.onkeydown = (e) => {
    if (
      !enabled() ||
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === " ") stroke(cursor);
    else {
      const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"),
        dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
      cursor = [
        Math.max(
          0,
          Math.min(layers[index].cells[0].length - 1, cursor[0] + dx),
        ),
        Math.max(0, Math.min(layers[index].cells.length - 1, cursor[1] + dy)),
      ];
      draw();
    }
  };
  canvas.onfocus = canvas.onblur = draw;
  return {
    load(map: Tilemap, color?: string) {
      pointer = null;
      prev = null;
      index = 0;
      cursor = [0, 0];
      preserveLegacy = "cells" in map;
      layers = structuredClone(tileLayers(map, color));
      if (preserveLegacy) layers[0].name = t("Ground");
      sync();
    },
    read(size: number): Tilemap {
      return preserveLegacy
        ? { size, cells: [...layers[0].cells] }
        : { size, layers: structuredClone(layers) };
    },
  };
}
