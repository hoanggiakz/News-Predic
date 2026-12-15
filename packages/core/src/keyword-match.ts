/**
 * Canonical form for keyword comparison: NFC so composed and decomposed Vietnamese letters are equal,
 * lower case, and runs of whitespace collapsed to one space.
 */
export function normalizeText(value: string): string {
  return value.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

// A term matches only as a whole phrase: no letter, combining mark or digit may touch either end.
// Accents stay significant ("xe" never matches "xé") because NFC keeps them inside the letter.
function phrasePattern(normalizedTerm: string): RegExp {
  return new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])${escapeRegExp(normalizedTerm)}(?![\\p{L}\\p{M}\\p{N}])`,
    'u',
  );
}

function containsPhrase(normalizedText: string, term: string): boolean {
  const normalizedTerm = normalizeText(term);
  return normalizedTerm !== '' && phrasePattern(normalizedTerm).test(normalizedText);
}

/** BR-203: whether `text` contains any of the exclude terms, as whole phrases. */
export function hasExcludedKeyword(text: string, exclude: readonly string[]): boolean {
  const normalizedText = normalizeText(text);
  return exclude.some((term) => containsPhrase(normalizedText, term));
}

/**
 * Returns the include terms found in `text`, as written in config, in config order and without
 * duplicates. The caller appends the global exclude list to `exclude`.
 */
export function matchKeywords(
  text: string,
  include: readonly string[],
  exclude: readonly string[],
): string[] {
  // BR-203: one matching exclude term rules the whole niche out, whatever else matches.
  if (hasExcludedKeyword(text, exclude)) return [];

  const normalizedText = normalizeText(text);

  const matched: string[] = [];
  const seen = new Set<string>();
  for (const term of include) {
    const key = normalizeText(term);
    if (seen.has(key)) continue;
    seen.add(key);
    if (containsPhrase(normalizedText, term)) matched.push(term);
  }
  return matched;
}
