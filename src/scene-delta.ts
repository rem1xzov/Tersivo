// All callers compare their own projection. Never send an editor row to a
// scriptless consumer. Replacing changed rows also removes cleared fields.
export function rowDelta(before: any[], after: any[]) {
  const old = new Map(before.map((o) => [o.id, o]));
  const current = new Set(after.map((o) => o.id));
  const upsert = after.filter(
    (o) => JSON.stringify(old.get(o.id)) !== JSON.stringify(o),
  );
  const removed = before.filter((o) => !current.has(o.id)).map((o) => o.id);
  const order = after.map((o) => o.id);
  return {
    upsert,
    removed,
    ...(order.every((id, i) => before[i]?.id === id) ? {} : { order }),
  };
}

export function applyRows(before: any[], change: ReturnType<typeof rowDelta>) {
  const rows = new Map(before.map((o) => [o.id, o]));
  for (const id of change.removed) rows.delete(id);
  for (const row of change.upsert) rows.set(row.id, row);
  const order =
    change.order ?? before.map((o) => o.id).filter((id) => rows.has(id));
  if (
    order.length !== rows.size ||
    order.some((id) => !rows.has(id)) ||
    new Set(order).size !== order.length
  )
    throw Error("Invalid scene delta");
  return order.map((id) => rows.get(id));
}

// A stateless repair call still needs current facts for every target. Send
// those rows in full plus a bounded change manifest, never raw source fields.
export function repairContext(
  page,
  base,
  current,
  ids: number[],
  revision: number,
) {
  if (
    !page?.objects ||
    page.revision !== revision ||
    !Number.isSafeInteger(revision)
  )
    return page;
  const { upsert, removed } = rowDelta(base, current);
  const old = new Map<number, any>(base.map((o) => [o.id, o]));
  const changed = upsert.map((o) => {
    const prior = old.get(o.id);
    return prior
      ? {
          id: o.id,
          fields: [
            ...new Set([...Object.keys(prior), ...Object.keys(o)]),
          ].filter((k) => JSON.stringify(o[k]) !== JSON.stringify(prior[k])),
        }
      : { id: o.id, created: true };
  });
  if (!changed.length && !removed.length) return page;
  const wanted = new Set([...ids, ...changed.map((o) => o.id)]);
  const live = new Map<number, any>(current.map((o) => [o.id, o]));
  for (const id of wanted)
    if (live.get(id)?.parent) wanted.add(live.get(id).parent);
  // Keep explicitly matched rows, gameplay actors and diagnostics subjects.
  const objects = page.objects.filter(
    (o) =>
      wanted.has(o.id) ||
      o.role ||
      o.rpg ||
      o.trigger ||
      o.door ||
      o.body ||
      o.terrain ||
      o.camera2d ||
      page.matchedIds?.includes(o.id),
  );
  if (!objects.length) return page;
  const compact = {
    ...page,
    objects,
    omittedObjects:
      (page.omittedObjects ?? 0) + page.objects.length - objects.length,
    changes: { baseRevision: revision, staged: true, changed, removed },
  };
  return JSON.stringify(compact).length < JSON.stringify(page).length
    ? compact
    : page;
}
