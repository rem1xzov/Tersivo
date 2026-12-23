// Memory-only observations. MCP clientInfo.name is self-reported, not an identity proof.
export const SELF_NAME = "tersivo-editor-self-check";
export const TOOL_NAMES = [
  "state",
  "errors",
  "input",
  "assets",
  "collisions",
  "play",
  "stop",
  "undo",
  "redo",
  "create",
  "set",
  "delete",
  "scene_query",
  "apply_batch",
  "project_graph",
  "project_propose",
  "campaign_playtest",
  "project_state",
  "project_edit",
  "project_file",
  "playtest",
];
export function evidenceTracker(now = Date.now) {
  type Row = {
    name: string;
    connectedAt: number | null;
    lastTool: string | null;
    toolAt: number | null;
  };
  const rows = new Map<string, Row>();
  return {
    observe(raw: unknown, op?: string) {
      if (
        typeof raw !== "string" ||
        !raw.trim() ||
        (op && !TOOL_NAMES.includes(op))
      )
        return;
      const name = raw
        .replace(/[^\p{L}\p{N}._ @()/-]/gu, "")
        .trim()
        .slice(0, 64);
      if (!name) return;
      const val = rows.get(name) ?? {
        name,
        connectedAt: null,
        lastTool: null,
        toolAt: null,
      };
      if (op) {
        val.lastTool = op;
        val.toolAt = now();
      } else val.connectedAt = now();
      rows.delete(name);
      rows.set(name, val);
      if (rows.size > 20) rows.delete(rows.keys().next().value);
    },
    read() {
      return {
        external: [...rows.values()]
          .filter((x) => x.name !== SELF_NAME)
          .reverse()
          .map((x) => ({ ...x })),
        self: rows.has(SELF_NAME) ? { ...rows.get(SELF_NAME) } : null,
      };
    },
  };
}
