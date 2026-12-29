import { russian } from "./i18n-ru";
export type Language = "en" | "ru";
const key = "tersivo.ui.language";
const listeners = new Set<() => void>();
let current: Language = "en";
export const detectLanguage = (candidate?: string): Language =>
  /^ru(?:-|$)/i.test(candidate || "") ? "ru" : "en";
export function registerRussian(entries: Record<string, string>) {
  Object.assign(russian, entries);
}
export const language = () => current;
export function t(english: string, values: Record<string, unknown> = {}) {
  const pattern =
    current === "ru" && Object.hasOwn(russian, english)
      ? russian[english]
      : english;
  return pattern.replace(/\{(\w+)\}/g, (original, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : original,
  );
}
export function onLanguageChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function setLanguage(next: Language, persist = false) {
  if (next !== "ru" && next !== "en") return;
  if (typeof document !== "undefined") document.documentElement.lang = next;
  if (persist)
    try {
      localStorage.setItem(key, next);
    } catch {
      /* local-only preference */
    }
  if (current === next) return;
  current = next;
  listeners.forEach((fn) => fn());
}
export function initLocale() {
  let pref: string | null = null;
  try {
    pref = localStorage.getItem(key);
  } catch {
    /* sandboxed export */
  }
  setLanguage(
    pref === "ru" || pref === "en" ? pref : detectLanguage(navigator.language),
  );
}
type Binding = { node: Node; render: () => void };
const bindings = new Set<Binding>();
const bound = new WeakSet<Node>();
const dynamic = new Map<Element, () => string>();
onLanguageChange(() => {
  for (const binding of bindings) {
    if (binding.node.isConnected) binding.render();
    else bindings.delete(binding);
  }
  for (const [el, render] of dynamic) {
    if (el.isConnected) el.textContent = render();
    else dynamic.delete(el);
  }
});
function bind(node: Node, render: () => void) {
  bindings.add({ node, render });
  render();
}
const normalize = (s: string) => s.trim().replace(/\s+/g, " ");
/** Bind only newly constructed *static UI* before user/project content is inserted.
 * No document observer: never translate scripts, prompts, filenames, model replies or assets. */
export function localizeStatic(root: Document | Element) {
  const elements = [
    ...(root instanceof Element ? [root] : []),
    ...root.querySelectorAll("*"),
  ];
  for (const el of elements) {
    if (bound.has(el) || el.closest("script,style,svg,[data-no-i18n]"))
      continue;
    bound.add(el);
    if (el.tagName === "OPTION" && !el.hasAttribute("value"))
      el.setAttribute("value", (el as HTMLOptionElement).value);
    for (const attr of ["aria-label", "placeholder", "title"]) {
      const raw = el.getAttribute(attr);
      if (!raw) continue;
      const english = normalize(raw);
      if (Object.hasOwn(russian, english))
        bind(el, () => el.setAttribute(attr, t(english)));
    }
    for (const node of [...el.childNodes]) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const raw = node.nodeValue || "",
        english = normalize(raw);
      if (!english || !Object.hasOwn(russian, english)) continue;
      const lead = raw.match(/^\s*/)?.[0] || "",
        tail = raw.match(/\s*$/)?.[0] || "";
      bind(node, () => {
        node.nodeValue = current === "en" ? raw : lead + t(english) + tail;
      });
    }
  }
}
// Explicitly bind output strings, including the case where UI chrome surrounds opaque user data.
export function liveText(el: Element, render: () => string) {
  dynamic.set(el, render);
  el.textContent = render();
}
export function diagnostic(raw: unknown): string {
  const text = String(raw ?? "");
  if (!text || current === "en") return text;
  if (Object.hasOwn(russian, text)) return t(text);
  if (text.startsWith("Scratch playtest failed before Review: ")) return "Предварительная игровая проверка не прошла: "+text.slice("Scratch playtest failed before Review: ".length).replace(/ No changes were committed\.$/," Изменения не применены.");
  const ref=text.match(/^(Missing model asset|Missing texture|Missing audio) (\(.*\))$/);
  if(ref)return t(ref[1])+" "+ref[2].replace(/^\(level /,"(уровень ").replace(/^\(prefab /,"(префаб ").replace(/^\(scene /,"(сцена ").replace(" / missing)"," / отсутствует)");
  const missingCli = text.match(
    /^(codex|opencode|claude) CLI not found\. Install the client or copy the bridge configuration\.$/,
  );
  if (missingCli)
    return t(
      "{client} CLI not found. Install the client or copy the bridge configuration.",
      { client: missingCli[1] },
    );
  let m: RegExpMatchArray | null;
  if ((m = text.match(/^Error: ([\s\S]*)$/)))
    return t("Error: {message}", { message: diagnostic(m[1]) });
  if ((m = text.match(/^Action (\d+): ([\s\S]*)$/)))
    return t("Action {index}: {message}", {
      index: m[1],
      message: diagnostic(m[2]),
    });
  if ((m = text.match(/^Script: ([\s\S]*)$/)))
    return t("Script: {message}", { message: m[1] });
  if (
    (m = text.match(
      /^Provider HTTP (\d+) — check endpoint, model, key and quota$/,
    ))
  )
    return t("Provider HTTP {code} — check endpoint, model, key and quota", {
      code: m[1],
    });
  if (
    (m = text.match(
      /^(Bridge verified\.|Registered\. Restart your client\.) (\d+) tools · live state received\.$/,
    ))
  )
    return (
      t(m[1]) + " " + t("{count} tools · live state received.", { count: m[2] })
    );
  if (
    (m = text.match(
      /^Could not register with (codex|claude)\. Check CLI installation or copy the config\.$/,
    ))
  )
    return t(
      "Could not register with {client}. Check CLI installation or copy the config.",
      { client: m[1] },
    );
  if (
    /^Secret Service unavailable or locked\. Could not (?:lookup|store|clear) the key\.$/.test(
      text,
    )
  )
    return t("Secret Service is unavailable.");
  if (
    /^Install libsecret-tools and unlock a Secret Service keyring to (?:lookup|store|clear) the key\. Nothing was changed\.$/.test(
      text,
    )
  )
    return t(
      "Install libsecret-tools and unlock a Secret Service keyring. Nothing was changed.",
    );
  return text;
}
