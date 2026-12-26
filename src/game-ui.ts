import { uiTimeline } from "./timeline";
import { z } from "zod";

export const anchors = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "center",
] as const;
export const kinds = [
  "label",
  "health",
  "inventory",
  "objective",
  "button",
] as const;
export const buttonActions = ["openMenu", "closeMenu", "interact"] as const;
const widget = z
  .object({
    id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/),
    kind: z.enum(kinds),
    label: z.string().trim().max(80).optional(),
    screen: z.enum(["hud", "menu"]).default("hud"),
    anchor: z.enum(anchors).default("top-left"),
    timeline: uiTimeline.optional(),
    action: z.enum(buttonActions).optional(),
  })
  .strict()
  .superRefine((w, ctx) => {
    if (
      (w.kind === "button") !== !!w.action ||
      (w.action === "openMenu" && w.screen !== "hud") ||
      (w.action === "closeMenu" && w.screen !== "menu") ||
      (w.action === "interact" && w.screen !== "hud") ||
      (w.kind === "label" && !w.label)
    )
      ctx.addIssue({
        code: "custom",
        message: "Invalid game UI control for this screen.",
      });
  });
export const gameUILayout = z
  .array(widget)
  .max(16)
  .refine(
    (a) => new Set(a.map((w) => w.id)).size === a.length,
    "Duplicate game UI widget ID.",
  );
export type GameWidget = z.infer<typeof widget>;
export type UiCommand = { widget: string } | { dismiss: true } | { dialogue: true };

/** Authored buttons are capabilities, not commands from arbitrary scripts.
 * Always use the actual current layout. A click feeds E for one simulation step,
 * without timers or releasing the keyboard user's held keys. */
export class GameUiSession {
  menu = false;
  private interact = false;
  reset() {
    this.menu = this.interact = false;
  }
  dispatch(layout: GameWidget[], cmd: UiCommand, game: { keys: Set<string>; status?: ()=>any }) {
    if (!cmd || typeof cmd !== "object") return false;
    if ("dismiss" in cmd && cmd.dismiss === true && this.menu) {
      this.menu = false;
      game.keys.clear();
      return true;
    }
    if("dialogue" in cmd && cmd.dialogue===true && !this.menu){
      const status=game.status?.();
      if(!status?.rpg?.dialogue||status.result)return false;
      this.interact=true;return true;
    }
    const w = layout.find(
      (w) =>
        "widget" in cmd &&
        w.id === cmd.widget &&
        w.kind === "button" &&
        w.screen === (this.menu ? "menu" : "hud"),
    );
    if (!w) return false;
    switch (w.action) {
      case "openMenu":
        this.menu = true;
        this.interact = false;
        game.keys.clear();
        break;
      case "closeMenu":
        this.menu = false;
        game.keys.clear();
        break;
      case "interact":
        this.interact = true;
        break;
      default:
        return false;
    }
    return true;
  }
  step(game: { keys: Set<string> }, advance: () => void) {
    if (this.menu) return;
    const injected = this.interact && !game.keys.has("KeyE");
    this.interact = false;
    if (injected) game.keys.add("KeyE");
    try {
      advance();
    } finally {
      if (injected) game.keys.delete("KeyE");
    }
  }
}
