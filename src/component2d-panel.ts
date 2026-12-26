import { mountTilePainter } from "./tilemap-panel";
import {guardForm,saveForm} from "./selection-ui";
import { t, localizeStatic, registerRussian, liveText, diagnostic } from "./i18n";
registerRussian({
  "2D components": "Компоненты 2D",
  "Side camera": "Боковая камера",
  "Visible height": "Высота кадра",
  "Sprite atlas": "Атлас спрайта",
  "Tile grid": "Сетка тайлов",
  "Atlas columns": "Столбцы атласа",
  "Atlas rows": "Строки атласа",
  "Animation frames": "Кадры анимации",
  "Frames per second": "Кадров в секунду",
  "Cell size": "Размер клетки",
  "Apply component": "Применить компонент",
  "Remove component": "Удалить компонент",
  "Side view": "Вид сбоку",
  "Right drag to pan · Wheel to zoom":
    "Правая кнопка: панорама · Колесо: масштаб",
  "A/D · Space to jump": "A/D · Пробел: прыжок",
});
let pane,
  cur,
  signature = "",
  busy = false;
const q = (s) => pane.querySelector(s);
let painter: ReturnType<typeof mountTilePainter>;
function fields() {
  const k = q("select").value;
  q(".sprite-fields").hidden = k !== "sprite";
  q(".tile-fields").hidden = k !== "tiles";
  q(".camera-fields").hidden = k !== "camera";
  for (const group of pane.querySelectorAll(
    ".sprite-fields,.tile-fields,.camera-fields",
  ))
    for (const input of group.querySelectorAll("input,textarea"))
      input.disabled = group.hidden;

}
function mount() {
  pane = document.createElement("details");
  pane.className = "component-2d";
  pane.id = "component2d";
  pane.innerHTML = `<summary>2D components</summary><form><fieldset><select aria-label="2D components"><option value="camera">Side camera</option><option value="sprite">Sprite atlas</option><option value="tiles">Tile grid</option></select><div class="camera-fields"><label>Visible height<input name="height" type="number" min="2" max="64" step="0.25"></label></div><div class="sprite-fields"><label>Atlas columns<input name="columns" type="number" min="1" max="16"></label><label>Atlas rows<input name="rows" type="number" min="1" max="16"></label><label>Animation frames<input name="frames" type="number" min="1" max="256"></label><label>Frames per second<input name="fps" type="number" min="1" max="30"></label></div><div class="tile-fields"><label>Cell size<input name="size" type="number" min="0.25" max="4" step="0.25"></label></div><button type="submit">Apply component</button> <button type="button" class="rm">Remove component</button></fieldset><output role="status"></output></form>`;
  document.getElementById("extra").append(pane);
  localizeStatic(pane);
  q("select").onchange = fields;
  painter = mountTilePainter(q(".tile-fields"));
  guardForm(q("form"));
  q("form").onsubmit = (e) => {
    e.preventDefault();
    void write(false);
  };
  q(".rm").onclick = () => void write(true);
}
async function write(remove) {
  if (busy || !cur) return;
  const id = cur.id;
  const n = (k) => Number(q(`[name=${k}]`).value),
    k = q("select").value;
  let patch;
  if (remove)
    patch =
      cur.kind === "Camera"
        ? { camera2d: null }
        : { tilemap2d: null, sprite2d: null };
  else if (k === "camera")
    patch = {
      camera2d: { height: n("height") },
      r: [0, 0, 0],
      p: [cur.p[0], cur.p[1], cur.p[2] > 0.1 ? cur.p[2] : 10],
    };
  else if (k === "sprite")
    patch = {
      sprite2d: {
        columns: n("columns"),
        rows: n("rows"),
        frames: n("frames"),
        fps: n("fps"),
      },
      tilemap2d: null,
    };
  else
    patch = {
      tilemap2d: painter.read(n("size")),
      sprite2d: null,
      body: "Static",
      s: [1, 1, 1],
      r: [0, 0, 0],
      p: [cur.p[0], cur.p[1], 0],
    };
  busy = true;
  try {
    const result = await saveForm(q("form"),id,patch);
    if (cur?.id === id)
      q("output").textContent = result?.error
        ? diagnostic(result.error)
        : t("Saved");
  } catch (e) {
    if (cur?.id === id) q("output").textContent = diagnostic(String(e));
  } finally {
    busy = false;
  }
}
export function syncComponent2D(row, playing) {
  if (!pane) mount();
  pane.hidden = !(row?.camera2d || row?.sprite2d || row?.tilemap2d);
  if (pane.hidden) {
    pane.open = false;
    cur = null;
    signature = "";
    return;
  }
  const sig = JSON.stringify([
    row.id,
    row.camera2d,
    row.sprite2d,
    row.tilemap2d,
    playing,
  ]);
  if(cur?.id !== row.id) pane.open=true;
  cur = row;
  if (sig === signature) return;
  signature = sig;
  const select = q("select");
  select.hidden = true;
  select.value =
    row.kind === "Camera" ? "camera" : row.tilemap2d ? "tiles" : "sprite";
  liveText(q("summary"),()=>t(row.camera2d?"Side camera":row.tilemap2d?"Tile grid":"Sprite atlas"));
  for (const [k, v] of Object.entries({
    height: row.camera2d?.height ?? 8,
    columns: 1,
    rows: 1,
    frames: 1,
    fps: 6,
    ...row.sprite2d,
    size: row.tilemap2d?.size ?? 1,
  }))
    q(`[name=${k}]`).value = v;
  if(row.tilemap2d) painter.load(row.tilemap2d,row.color);
  q("fieldset").disabled = playing;
  q(".rm").disabled = !(row.camera2d || row.tilemap2d || row.sprite2d);
  q("output").textContent = "";
  fields();
}
