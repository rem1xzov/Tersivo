// Validation unions can otherwise tell a small model just "Invalid input".
// Select a useful branch from the actual shape; bound traversal even for nested unions.
// Never return the offending value, script bodies, or the complete rejected plan.
type Issue = {
  code: string;
  path?: PropertyKey[];
  message?: string;
  errors?: Issue[][];
};
type FieldIssue = { path: string; code: string; detail: string };
export function proposalIssues(issues: Issue[], input: unknown): FieldIssue[] {
  if (input && typeof input === "object" && !Object.hasOwn(input,"actions") &&
      !Object.hasOwn(input,"stages") && Object.values(input).some(v => v && typeof v === "object" &&
        (Object.hasOwn(v,"actions") || Object.hasOwn(v,"stages"))))
    return [{path:"proposal",code:"wrapper",detail:"Remove the wrapper. Put message and actions or stages directly at the root."}];
  // Explain structural conflicts before ranking branches. A strict union
  // otherwise reports one of the mutually exclusive keys as merely unknown.
  if (input && typeof input === "object") {
    const conflicts: FieldIssue[] = [];
    for (const [a,b,detail] of [
      ["actions","stages","Use actions alone for a single build. For staged edits put actions only inside stages."],
      ["test","tests","Use tests alone for independent runs. Put each scenario's steps and assertions inside its own entry."],
    ]) {
      if (Object.hasOwn(input,a) && Object.hasOwn(input,b))
        conflicts.push({path:"proposal",code:"exclusive_sections",detail});
    }
    if (conflicts.length) return conflicts;
  }
  let remaining = 160;
  function collect(
    items: Issue[],
    parent: PropertyKey[] = [],
    depth = 0,
  ): { rows: FieldIssue[]; cost: number } {
    let cost = 0;
    const rows: FieldIssue[] = [];
    for (const i of items.slice(0, 12)) {
      if (depth > 6 || remaining-- <= 0) break;
      const path = parent.concat(i.path || []);
      if (i.code === "invalid_union" && i.errors?.length) {
        const groups = i.errors
          .slice(0, 12)
          .map((g) => collect(g, path, depth + 1))
          .filter((x) => x.rows.length);
        const best = groups.sort((a, b) => a.cost - b.cost)[0];
        if (best) {
          cost += best.cost;
          rows.push(...best.rows);
          continue;
        }
      }
      let observed: any = input;
      for (const k of path)
        observed =
          observed != null && Object.hasOwn(observed, k)
            ? observed[k]
            : undefined;
      const key = path.at(-1),
        missing = observed === undefined;
      // Other branches' absent keys and wrong discriminators must not beat an
      // issue on a real field of the chosen operation.
      cost +=
        1 +
        (missing ? (path.length === 1 && (["actions","stages","test","tests"].includes(String(key))) ? 80 : 4) : 0) +
        (["kind", "op", "shape", "type"].includes(String(key)) &&
        i.code === "invalid_value"
          ? 20
          : 0) +
        (i.code === "unrecognized_keys" ? 2 : 0);
      const safePath =
        path
          .slice(0, 10)
          .map((p) =>
            typeof p === "number"
              ? p
              : typeof p === "string" && /^[a-zA-Z][\w]{0,40}$/.test(p)
                ? p
                : "field",
          )
          .join(".") || "proposal";
      const detail = i.code === "unrecognized_keys"
        ? "Unknown field; use the documented schema."
        : String(i.message || "Check this field.").slice(0, 110);
      rows.push({ path: safePath, code: i.code, detail });
    }
    return { rows, cost };
  }
  return collect(issues).rows.slice(0, 3);
}
