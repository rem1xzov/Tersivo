// Only authored UUID fields. Never infer dependencies from text or script bodies.
type Ref = {
  level?: string;
  prefab?: string;
  object?: number;
  field: "music" | "texture" | "asset";
  id: string;
  expected: "Audio" | "Texture" | "Model";
};
export function rowReferences(row: any): Ref[] {
  const refs: Ref[] = [];
  if (row?.kind === "Model" && !row.mesh)
    refs.push({
      object: row.id,
      field: "asset",
      id: row.asset,
      expected: "Model",
    });
  if (row?.texture)
    refs.push({
      object: row.id,
      field: "texture",
      id: row.texture,
      expected: "Texture",
    });
  return refs;
}
export function requireAsset(assets, ref: Ref) {
  const actual = assets[ref.id]?.type;
  if (actual === ref.expected) return;
  const label = {
    Model: "Missing model asset",
    Texture: "Missing texture",
    Audio: "Missing audio",
  }[ref.expected];
  const scope = ref.level
    ? "level " + ref.level
    : ref.prefab
      ? "prefab " + ref.prefab
      : "scene";
  throw Error(
    label +
      " (" +
      scope +
      (ref.object != null ? " #" + ref.object : "") +
      " · " +
      ref.field +
      " = " +
      (ref.id ?? "unset") +
      " · " +
      ref.expected +
      " / " +
      (actual ?? "missing") +
      ")",
  );
}
export function dependencies(doc, includePrefabs = true) {
  const refs: Ref[] = [],
    used = new Set<string>();
  function add(ref: Ref) {
    requireAsset(doc.assets, ref);
    refs.push(ref);
    if (!ref.prefab) used.add(ref.id);
  }
  for (const l of doc.levels) {
    if (l.music)
      add({ level: l.id, field: "music", id: l.music, expected: "Audio" });
    for (const row of l.objects)
      for (const ref of rowReferences(row)) add({ ...ref, level: l.id });
  }
  if (includePrefabs)
    for (const p of doc.prefabs ?? [])
      for (const row of p.objects)
        for (const ref of rowReferences(row)) add({ ...ref, prefab: p.id });
  return { used, refs };
}
export function dependencyPage(doc, q) {
  const { used, refs } = dependencies(doc);
  const matches = q.id ? refs.filter((r) => r.id === q.id) : refs;
  const offset = q.offset ?? 0,
    references = matches.slice(offset, offset + (q.limit ?? 16));
  return {
    library: Object.keys(doc.assets).length,
    exported: used.size,
    total: matches.length,
    references,
    nextOffset:
      offset + references.length < matches.length
        ? offset + references.length
        : null,
  };
}
