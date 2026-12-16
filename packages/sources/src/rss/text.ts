// Spec 002 R2: titles and descriptions of RSS items are stored as plain text. Feeds put HTML in
// them (VnExpress wraps a linked image before the summary), and entities may appear either way.

// The named entities news feeds actually use. An unknown name is left as written rather than
// guessed at.
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  middot: '·',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
};

// Script and style bodies are code, not text a reader sees.
const HIDDEN_ELEMENT = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/giu;
const COMMENT = /<!--[\s\S]*?-->/gu;
// A tag starts with a letter (or / and a letter), so "a < b" in plain text is left alone.
const TAG = /<\/?[a-z][^>]*>/giu;
const ENTITY = /&(#\d+|#x[\da-f]+|[a-z][a-z\d]*);/giu;
const WHITESPACE = /\s+/gu;

const MAX_CODE_POINT = 0x10ffff;

function isSurrogate(codePoint: number): boolean {
  return codePoint >= 0xd800 && codePoint <= 0xdfff;
}

function decodeEntity(match: string, body: string): string {
  if (body.startsWith('#')) {
    const hex = body[1] === 'x' || body[1] === 'X';
    const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (codePoint > MAX_CODE_POINT || isSurrogate(codePoint)) return match;
    return String.fromCodePoint(codePoint);
  }
  return NAMED_ENTITIES[body.toLowerCase()] ?? match;
}

/**
 * Strips tags, decodes entities in a single pass (so "&amp;lt;" becomes "&lt;", not "<") and
 * collapses whitespace. Returns null when no text is left.
 */
export function toPlainText(html: string): string | null {
  const text = html
    .replace(HIDDEN_ELEMENT, ' ')
    .replace(COMMENT, ' ')
    .replace(TAG, ' ')
    .replace(ENTITY, decodeEntity)
    .replace(WHITESPACE, ' ')
    .trim();
  return text === '' ? null : text;
}
