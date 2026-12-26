// Shared lexical normalization for local search only. Never index script text,
// full entity JSON, model bytes, configuration, prompts from other sessions or paths.
export const normalizeLabel = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/ё/g, "е");
export const labelWords = (s: string): string[] =>
  normalizeLabel(s).match(/[\p{L}\p{N}]+/gu) ?? [];
export function wordKey(word: string) {
  if (!/^[а-я]+$/.test(word)) return word;
  const adj = word.match(
    /^([а-я]{3,}?)(?:ыми|ими|ого|его|ому|ему|ую|юю|ая|яя|ое|ее|ые|ие|ых|их|ый|ий|ым|им)$/u,
  );
  if (adj) return adj[1];
  return word.replace(
    /^([а-я]{3,}?)(?:ьями|ьях|ьев|ья|ами|ями|ому|ой|ей|ом|ем|ах|ях|ов|ев|ам|ям|а|я|ы|и|у|ю|е|о|ь)$/u,
    "$1",
  );
}

// NFKC folds the numero sign to "No". Use one grammar for scene search
// and history so a reference copied from the Russian inspector works in both.
export const objectIdPattern = /(?:#|№|\b(?:id|no)\.?\s*[:=]?\s*)\s*(\d{1,9})(?!\d)/gi;
