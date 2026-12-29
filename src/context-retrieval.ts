// One ranked, read-only view over the same authored IDs/registry that the editor uses.
// Ranking changes visibility, never edit permissions. No model or embeddings needed.
import { keyForAsset, worldCatalog } from "./asset-registry";
import { objectIdPattern, normalizeLabel, labelWords, wordKey } from "./context-terms";

import {relationEvidence} from "./context-relation";

const safeName = (s: unknown) =>
  typeof s === "string" ? (s.split(/[\\/]/).at(-1) || "").slice(0, 80) : "";
const labels = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 16) : [];
const meaningful = (s: string) => s.length > 1 && !/^\d+$/.test(s);

export function sceneRetrieval(
  rows: any[],
  assets: any[],
  prompt: string,
  selectedId?: number,
  priorityIds: number[] = [],
) {
  const request = normalizeLabel(prompt);
  const words = new Set(
    labelWords(request).filter(meaningful).slice(0, 80).map(wordKey),
  );
  const membership = (fields: unknown[]) => {
    const used = new Set<string>();
    for (const s of fields)
      if (typeof s === "string") {
        for (const token of labelWords(s)) {
          const k = wordKey(token);
          if (words.has(k)) used.add(k);
        }
      }
    return Math.min(12, used.size);
  };
  // Numeric references and failure evidence are ordered, not soft hints.
  // Label matches must not displace a failed checkpoint from a compact page.
  const pins = new Map<number, number>();
  function pin(id: number) {
    if (!pins.has(id)) pins.set(id, pins.size);
  }
  priorityIds.slice(0,32).forEach(pin);
  for (const match of request.matchAll(objectIdPattern)) pin(Number(match[1]));
  if (selectedId) pin(selectedId);
  const evidence=relationEvidence(rows,prompt);
  if(evidence){
    // Evidence is not edit authority; ties are explicit, not broken by page order.
    pin(evidence.reference.id);
    evidence.ranked.forEach(hit=>pin(hit.id));
  }
  const byAsset = new Map<string, any>(assets.map((a) => [a.id, a]));
  const ranked = rows
    .map((o) => {
      const ref = keyForAsset(o.asset),
        asset = byAsset.get(o.asset);
      const match =
        membership([o.name,...o.tags??[]]) * 50 +
        membership([
          o.kind,
          o.role,
          o.rpg?.type,
          o.rpg?.key,
          o.rpg?.chain?.id,
          ref?.key,
          ...labels(ref?.aliases),
          ...labels(ref?.tags),
          safeName(asset?.name),
          ...labels(asset?.tags),
        ]) *
          15;
      const relevance = pins.has(o.id) ? 1 + match : match;
      return {
        row: o,
        relevance,
        score:
          relevance +
          (o.role === "Player" ? 7 : o.role && o.role !== "None" ? 5 : 0) +
          (o.rpg ? 4 : 0),
      };
    })
    .sort((a, b) =>
      (pins.get(a.row.id) ?? pins.size) - (pins.get(b.row.id) ?? pins.size) ||
      b.score - a.score || a.row.id - b.row.id);
  const linked = new Set<string>();
  for (const x of ranked.slice(0, 8))
    if (x.relevance)
      for (const id of [x.row.asset, x.row.texture]) if (id) linked.add(id);
  const rankAssets = (a, b) => b.score - a.score || a.order - b.order;
  const assetRows = assets
    .map((a, order) => ({
      a,
      order,
      score:
        (request.includes(String(a.id).toLowerCase()) ? 10000 : 0) +
        (linked.has(a.id) ? 2000 : 0) +
        50 * membership([safeName(a.name)]) +
        15 * membership([...labels(a.tags), ...labels(a.aliases)]),
    }))
    .sort(rankAssets);
  const kit = worldCatalog
    .map((a, order) => ({
      a,
      order,
      score:
        (linked.has(a.id) ? 2000 : 0) +
        50 * membership([a.key, a.name, ...a.aliases]) +
        15 * membership(a.tags),
    }))
    .sort(rankAssets);
  return { ranked, assetRows, kit, evidence };
}

export function assetPage(
  ordered: ReturnType<typeof sceneRetrieval>,
  compact: boolean,
) {
  const pageSize = compact ? 5 : 12;
  const assets = ordered.assetRows.slice(0, pageSize).map(({ a }) => ({
    id: a.id,
    type: a.type,
    name: safeName(a.name),
    ...(a.source && a.type === "Model"
      ? {
          source: a.source,
          tags: labels(a.tags).slice(0, 8),
          nominalSize: a.nominalSize ?? null,
          placement: a.placement ?? "asset-origin",
          hasAuthoredCollider: !!a.collider,
        }
      : {}),
  }));
  // Discovery stays complete even when none of the labels matches. Detailed
  // descriptions/placement are fetched locally only for relevant entries.
  const relevant = ordered.kit.filter((x) => x.score).slice(0, compact ? 1 : 4);
  return {
    worldKit: ordered.kit.map((x) => x.a.key),
    ...(relevant.length
      ? {
          worldKitDetails: relevant.map(({ a }) => ({
            key: a.key,
            size: a.size,
            description: a.description,
            placement: a.placement,
            hasAuthoredCollider: !!a.collider,
          })),
        }
      : {}),
    assets,
    omittedAssets: ordered.assetRows.length - assets.length,
  };
}

// An index of authored connections, not current runtime state or proof a flag
// will fire. IDs from outside the text page provide useful next lookup targets.
export function authoredSignals(ranked:ReturnType<typeof sceneRetrieval>["ranked"]) {
  const sources:any[]=[];
  let total=0, size=0;
  for (const {row:r} of ranked) {
    const t=r.trigger, flag=r.door?.flag, meter=t?.meter;
    if (!t?.set && !t?.require && !flag && !meter?.key) continue;
    total++;
    const entry={id:r.id,...(t?.set?{setsFlag:t.set}:{}),...(t?.require?{requiresFlag:t.require}:{}),
      ...(flag?{opensOnFlag:flag}:{}),...(meter?.key?{meter:meter.key}:{})};
    const n=Buffer.byteLength(JSON.stringify(entry))+1;
    if (sources.length<12 && size+n<=850) { sources.push(entry); size+=n; }
  }
  return total ? {authoredSignals:{sources,omitted:total-sources.length}} : {};
}
