import { randomUUID } from "node:crypto";
import { rowDelta } from "./scene-delta";
import { semanticPage } from "./semantic-scene";

// One-use, bounded process-local baselines. A client never supplies stored rows.
const pages = new Map<string, { key: string; page: any }>();
export function queryScene(
  rows,
  revision,
  request: any = {},
  identity: any = {},
) {
  const page = semanticPage(rows, revision, request, identity);
  if (!request?.sync) return page;
  const { sync, revision: guard, projectId, sceneId, ...filters } = request;
  const key = JSON.stringify([identity.projectId, identity.sceneId, filters]);
  const prior = pages.get(sync.cursor);
  if (prior) pages.delete(sync.cursor);
  const cursor = randomUUID();
  if (pages.size >= 32) pages.delete(pages.keys().next().value!);
  pages.set(cursor, { key, page: structuredClone(page) });
  const full = { ...page, cursor };
  if (
    !prior ||
    prior.key !== key ||
    prior.page.revision !== sync.revision ||
    revision < sync.revision
  )
    return full;
  const { objects, ...meta } = page;
  const packet = {
    ...meta,
    cursor,
    baseRevision: sync.revision,
    delta: rowDelta(prior.page.objects, objects),
  };
  return Buffer.byteLength(JSON.stringify(packet)) <
    Buffer.byteLength(JSON.stringify(full))
    ? packet
    : full;
}
