import type { MistakeEntry, PhrasebookEntry } from './types';

const FORMULA_PREFIX_CHARS = new Set(['=', '+', '-', '@', '\t', '\r']);
const FORMULA_LEADING_WS_RE = /^\s*[=+\-@]/;
const JA_RUBY_RE = /\{([^|{}]+)\|([^{}]+)\}/g;

/**
 * Neutralizes CSV/Excel formula injection (OWASP) by prefixing an apostrophe `'`
 * BEFORE RFC 4180 double-quoting when a cell begins with formula triggers.
 */
export function neutralizeCsvFormula(raw: string): string {
  let i = 0;
  while (i < raw.length && raw[i] === ' ') {
    i += 1;
  }
  const firstNonSpace = i < raw.length ? raw[i]! : '';
  return FORMULA_PREFIX_CHARS.has(firstNonSpace) || FORMULA_LEADING_WS_RE.test(raw)
    ? `'${raw}`
    : raw;
}

/** Converts JA `{kanji|kana}` inline markup to Anki furigana `kanji[kana]` syntax. */
export function formatAnkiText(raw: string, language?: string): string {
  if (language?.toLowerCase() !== 'ja') {
    return raw;
  }
  return raw.replace(JA_RUBY_RE, '$1[$2]');
}

/** Neutralizes spreadsheet formulas and encodes a CSV field per RFC 4180. */
export function escapeCsvField(raw: string): string {
  const safe = neutralizeCsvFormula(raw);
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildAnkiCsv(rows: string[][]): string {
  const lines = rows.map((cols) => cols.map(escapeCsvField).join(','));
  return `\uFEFF#separator:comma\n#html:false\n${lines.join('\n')}${lines.length > 0 ? '\n' : ''}`;
}

/** Exports active Mistake Bank items as UTF-8 BOM + OWASP-safe Anki CSV (`Front,Back,Tags`). */
export function exportMistakesToAnkiCsv(mistakes: ReadonlyArray<MistakeEntry>): string {
  const rows: string[][] = [];
  for (const item of mistakes) {
    if (item.deletedAt != null) {
      continue;
    }
    const lang = item.language;
    const front = [formatAnkiText(item.userUtterance, lang), item.patternSummary]
      .filter(Boolean)
      .join(' — ');
    const back = [formatAnkiText(item.correctedUtterance, lang), item.explanationVi]
      .filter(Boolean)
      .join('\n');
    const tags = `lingo-live ${lang} ${item.category} mistake`;
    rows.push([front, back, tags]);
  }
  return buildAnkiCsv(rows);
}

/** Exports active Phrasebook entries as UTF-8 BOM + OWASP-safe Anki CSV (`Front,Back,Tags`). */
export function exportPhrasebookToAnkiCsv(phrases: ReadonlyArray<PhrasebookEntry>): string {
  const rows: string[][] = [];
  for (const item of phrases) {
    if (item.deletedAt != null) {
      continue;
    }
    const lang = item.language;
    const front = formatAnkiText(item.phrase, lang);
    const backParts = [
      item.phonetics,
      item.meaningVi,
      item.contextNote ? formatAnkiText(item.contextNote, lang) : undefined,
    ].filter((part): part is string => Boolean(part && part.trim().length > 0));
    const tags = `lingo-live ${lang} phrasebook ${item.targetBand.replace(/\s+/g, '_')}`;
    rows.push([front, backParts.join('\n'), tags]);
  }
  return buildAnkiCsv(rows);
}
