import { transform } from "sucrase";
export function compile(rows) {
  const scripts = rows.filter((o) => o.script);
  if (scripts.length > 32) throw Error("Limit of 32 scripts");
  return scripts.map((o) => {
    if (o.body !== "Off" || o.role === "Player")
      throw Object.assign(Error("Use scripts on non-physical objects"), {
        scriptId: o.id,
      });
    try {
      const compiled = transform(o.script, { transforms: ["typescript"] }).code;
      return { id: o.id, compiled };
    } catch (e) {
      throw Object.assign(new Error("Script #" + o.id + ": " + e.message), {
        scriptId: o.id,
      });
    }
  });
}
