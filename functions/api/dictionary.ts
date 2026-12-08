type SupportedLang = 'en' | 'zh' | 'ja' | 'ko';

interface DictionarySensePayload {
  partOfSpeech?: string;
  meaningVi?: string;
  definitionL2?: string;
  example?: string;
}

export interface EdgeDictionaryPayload {
  phrase: string;
  phonetics?: string;
  meaningVi: string;
  example?: string;
  partOfSpeech?: string;
  meaningDetailVi?: string;
  definitionL2?: string;
  senses?: DictionarySensePayload[];
  synonyms?: string[];
  exampleVi?: string;
  jlptOrLevel?: string;
}

const VALID_LANGS = new Set<SupportedLang>(['en', 'zh', 'ja', 'ko']);
const USER_AGENT = 'LingoLive/0.3.0 (https://lingo-live-ea1.pages.dev)';
const UPSTREAM_TIMEOUT_MS = 4000;
const EDGE_CACHE_CONTROL = 'public, max-age=604800, stale-while-revalidate=86400';

const GTRANS_SL: Record<SupportedLang, string> = {
  en: 'en',
  zh: 'zh-CN',
  ja: 'ja',
  ko: 'ko',
};

const POS_VI_MAP: Record<string, string> = {
  noun: 'Danh từ',
  verb: 'Động từ',
  adjective: 'Tính từ',
  adverb: 'Trạng từ',
  exclamation: 'Thán từ',
  interjection: 'Thán từ',
  preposition: 'Giới từ',
  conjunction: 'Liên từ',
  pronoun: 'Đại từ',
  determiner: 'Từ hạn định',
  particle: 'Trợ từ',
  auxiliary: 'Trợ động từ',
  'ichidan verb': 'Động từ Ichidan',
  'godan verb': 'Động từ Godan',
  'suru verb': 'Động từ する',
  'i-adjective': 'Tính từ い',
  'na-adjective': 'Tính từ な',
  名詞: 'Danh từ',
  動詞: 'Động từ',
  形容詞: 'Tính từ',
  形容動詞: 'Tính từ na',
  副詞: 'Trạng từ',
  感動詞: 'Thán từ',
  助詞: 'Trợ từ',
  名词: 'Danh từ',
  动词: 'Động từ',
  形容词: 'Tính từ',
  副词: 'Trạng từ',
  叹词: 'Thán từ',
  명사: 'Danh từ',
  동사: 'Động từ',
  형용사: 'Tính từ',
  부사: 'Trạng từ',
  감탄사: 'Thán từ',
  대명사: 'Đại từ',
  조사: 'Trợ từ',
};

function mapPosToVi(raw?: string | null): string | undefined {
  if (!raw) {
    return undefined;
  }
  const cleaned = raw.trim();
  if (!cleaned) {
    return undefined;
  }
  const lower = cleaned.toLowerCase();
  if (POS_VI_MAP[cleaned]) {
    return POS_VI_MAP[cleaned];
  }
  if (POS_VI_MAP[lower]) {
    return POS_VI_MAP[lower];
  }
  for (const [key, label] of Object.entries(POS_VI_MAP)) {
    if (lower.includes(key)) {
      return label;
    }
  }
  return cleaned;
}

function cleanText(raw?: string | null, maxLen = 280): string | undefined {
  if (!raw) {
    return undefined;
  }
  const cleaned = raw
    .replace(/<[^>]+>/g, '')
    .replace(/\[[^\]]{1,40}\]/g, (m) => (m.includes('現代標準') || m.includes('漢語') ? '' : m))
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return undefined;
  }
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1).trimEnd()}…` : cleaned;
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

async function fetchJsonSafe(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs = UPSTREAM_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface GtransParsed {
  translatedText?: string;
  romanization?: string;
  bdSenses: DictionarySensePayload[];
  bdPrimaryJoined?: string;
  mdDefs: Array<{ partOfSpeech?: string; definition: string; example?: string }>;
  examples: string[];
}

async function fetchGtrans(
  fetchFn: typeof fetch,
  sl: string,
  tl: string,
  query: string,
): Promise<GtransParsed | null> {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}` +
    `&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&dt=md&dt=rm&dt=ex&q=${encodeURIComponent(query)}`;
  const raw = await fetchJsonSafe(fetchFn, url);
  if (!Array.isArray(raw)) {
    return null;
  }

  let translatedText = '';
  let romanization: string | undefined;
  if (Array.isArray(raw[0])) {
    const chunks: string[] = [];
    for (const seg of raw[0]) {
      if (!Array.isArray(seg)) {
        continue;
      }
      if (typeof seg[0] === 'string') {
        chunks.push(seg[0]);
      }
      if (typeof seg[3] === 'string' && seg[3].trim()) {
        romanization = seg[3].trim();
      } else if (!romanization && typeof seg[2] === 'string' && seg[2].trim()) {
        romanization = seg[2].trim();
      }
    }
    translatedText = chunks.join('').trim();
  }

  const bdSenses: DictionarySensePayload[] = [];
  const bdHighlights: string[] = [];
  if (Array.isArray(raw[1])) {
    for (const group of raw[1]) {
      if (!Array.isArray(group)) {
        continue;
      }
      const pos = mapPosToVi(typeof group[0] === 'string' ? group[0] : undefined);
      const terms = Array.isArray(group[1])
        ? group[1].filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : [];
      if (terms.length > 0) {
        const joined = terms.slice(0, 4).join(', ');
        bdSenses.push({
          ...(pos ? { partOfSpeech: pos } : {}),
          meaningVi: cleanText(joined, 160),
        });
        if (bdHighlights.length < 2) {
          bdHighlights.push(terms.slice(0, 3).join(', '));
        }
      }
    }
  }

  const mdDefs: Array<{ partOfSpeech?: string; definition: string; example?: string }> = [];
  if (Array.isArray(raw[12])) {
    for (const group of raw[12]) {
      if (!Array.isArray(group) || !Array.isArray(group[1])) {
        continue;
      }
      const pos = mapPosToVi(typeof group[0] === 'string' ? group[0] : undefined);
      for (const entry of group[1]) {
        if (!Array.isArray(entry) || typeof entry[0] !== 'string') {
          continue;
        }
        const def = cleanText(entry[0], 220);
        const ex = typeof entry[2] === 'string' ? cleanText(entry[2], 180) : undefined;
        if (def) {
          mdDefs.push({
            ...(pos ? { partOfSpeech: pos } : {}),
            definition: def,
            ...(ex ? { example: ex } : {}),
          });
        }
        if (mdDefs.length >= 4) {
          break;
        }
      }
      if (mdDefs.length >= 4) {
        break;
      }
    }
  }

  const examples: string[] = [];
  if (Array.isArray(raw[13]) && Array.isArray(raw[13][0])) {
    for (const row of raw[13][0]) {
      if (Array.isArray(row) && typeof row[0] === 'string') {
        const ex = cleanText(row[0], 180);
        if (ex) {
          examples.push(ex);
        }
      }
      if (examples.length >= 2) {
        break;
      }
    }
  }

  return {
    ...(translatedText ? { translatedText } : {}),
    ...(romanization ? { romanization } : {}),
    bdSenses,
    ...(bdHighlights.length > 0 ? { bdPrimaryJoined: bdHighlights.join('; ') } : {}),
    mdDefs,
    examples,
  };
}

function parseFreeDictApiResult(raw: unknown): {
  phonetics?: string;
  partOfSpeech?: string;
  definitions: Array<{ partOfSpeech?: string; definition: string; example?: string }>;
  synonyms: string[];
} {
  const empty = { definitions: [], synonyms: [] as string[] };
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { entries?: unknown }).entries)) {
    return empty;
  }
  const entries = (raw as { entries: Array<Record<string, unknown>> }).entries;
  const definitions: Array<{ partOfSpeech?: string; definition: string; example?: string }> = [];
  const synSet = new Set<string>();
  let phonetics: string | undefined;
  let primaryPos: string | undefined;

  for (const entry of entries) {
    if (!phonetics && Array.isArray(entry.pronunciations)) {
      const pron = entry.pronunciations.find((p): p is { text?: string } =>
        Boolean(p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string'),
      );
      if (pron?.text) {
        phonetics = cleanText(pron.text, 60);
      }
    }
    if (!phonetics && Array.isArray(entry.forms)) {
      const rom = entry.forms.find((f): f is { word?: string; tags?: string[] } =>
        Boolean(
          f &&
          typeof f === 'object' &&
          Array.isArray((f as { tags?: unknown[] }).tags) &&
          (f as { tags: string[] }).tags.includes('romanization'),
        ),
      );
      if (rom?.word) {
        phonetics = cleanText(rom.word, 60);
      }
    }
    const pos = mapPosToVi(typeof entry.partOfSpeech === 'string' ? entry.partOfSpeech : undefined);
    if (!primaryPos && pos) {
      primaryPos = pos;
    }
    if (Array.isArray(entry.synonyms)) {
      for (const syn of entry.synonyms) {
        if (typeof syn === 'string' && syn.trim() && synSet.size < 5) {
          synSet.add(syn.trim());
        }
      }
    }
    if (Array.isArray(entry.senses)) {
      for (const sense of entry.senses) {
        if (!sense || typeof sense !== 'object') {
          continue;
        }
        const sObj = sense as { definition?: unknown; examples?: unknown; synonyms?: unknown };
        if (typeof sObj.definition === 'string') {
          const def = cleanText(sObj.definition, 220);
          const ex =
            Array.isArray(sObj.examples) && typeof sObj.examples[0] === 'string'
              ? cleanText(sObj.examples[0], 180)
              : undefined;
          if (def && !def.includes('no-table-tags')) {
            definitions.push({
              ...(pos ? { partOfSpeech: pos } : {}),
              definition: def,
              ...(ex ? { example: ex } : {}),
            });
          }
        }
        if (Array.isArray(sObj.synonyms)) {
          for (const syn of sObj.synonyms) {
            if (typeof syn === 'string' && syn.trim() && synSet.size < 5) {
              synSet.add(syn.trim());
            }
          }
        }
        if (definitions.length >= 4) {
          break;
        }
      }
    }
  }

  return {
    ...(phonetics ? { phonetics } : {}),
    ...(primaryPos ? { partOfSpeech: primaryPos } : {}),
    definitions,
    synonyms: Array.from(synSet),
  };
}

function parseDictApiDev(raw: unknown): {
  phonetics?: string;
  partOfSpeech?: string;
  definitions: Array<{ partOfSpeech?: string; definition: string; example?: string }>;
  synonyms: string[];
} {
  const empty = { definitions: [], synonyms: [] as string[] };
  if (!Array.isArray(raw) || raw.length === 0) {
    return empty;
  }
  const first = raw[0] as Record<string, unknown>;
  let phonetics = typeof first.phonetic === 'string' ? cleanText(first.phonetic, 60) : undefined;
  if (!phonetics && Array.isArray(first.phonetics)) {
    const p = first.phonetics.find((item): item is { text?: string } =>
      Boolean(
        item &&
        typeof item === 'object' &&
        typeof (item as { text?: unknown }).text === 'string' &&
        (item as { text: string }).text.trim(),
      ),
    );
    phonetics = p?.text ? cleanText(p.text, 60) : undefined;
  }

  const definitions: Array<{ partOfSpeech?: string; definition: string; example?: string }> = [];
  const synSet = new Set<string>();
  let primaryPos: string | undefined;

  for (const item of raw) {
    if (
      !item ||
      typeof item !== 'object' ||
      !Array.isArray((item as { meanings?: unknown }).meanings)
    ) {
      continue;
    }
    for (const m of (item as { meanings: Array<Record<string, unknown>> }).meanings) {
      const pos = mapPosToVi(typeof m.partOfSpeech === 'string' ? m.partOfSpeech : undefined);
      if (!primaryPos && pos) {
        primaryPos = pos;
      }
      if (Array.isArray(m.synonyms)) {
        for (const syn of m.synonyms) {
          if (typeof syn === 'string' && syn.trim() && synSet.size < 5) {
            synSet.add(syn.trim());
          }
        }
      }
      if (Array.isArray(m.definitions)) {
        for (const d of m.definitions) {
          if (!d || typeof d !== 'object') {
            continue;
          }
          const dObj = d as { definition?: unknown; example?: unknown; synonyms?: unknown };
          const def =
            typeof dObj.definition === 'string' ? cleanText(dObj.definition, 220) : undefined;
          const ex = typeof dObj.example === 'string' ? cleanText(dObj.example, 180) : undefined;
          if (def) {
            definitions.push({
              ...(pos ? { partOfSpeech: pos } : {}),
              definition: def,
              ...(ex ? { example: ex } : {}),
            });
          }
          if (Array.isArray(dObj.synonyms)) {
            for (const syn of dObj.synonyms) {
              if (typeof syn === 'string' && syn.trim() && synSet.size < 5) {
                synSet.add(syn.trim());
              }
            }
          }
          if (definitions.length >= 4) {
            break;
          }
        }
      }
      if (definitions.length >= 4) {
        break;
      }
    }
  }

  return {
    ...(phonetics ? { phonetics } : {}),
    ...(primaryPos ? { partOfSpeech: primaryPos } : {}),
    definitions,
    synonyms: Array.from(synSet),
  };
}

const WIKI_SKIP_SECTION_RE =
  /語源|発音|活用|関連語|類義語|対義語|派生語|翻訳|参照|詞源|發音|词源|发音|어원|발음|참조|유의어|반의어|파생어|와고|漢字表記/;
const WIKI_POS_SECTION_RE =
  /^(名詞|動詞|形容詞|形容動詞|副詞|感動詞|助詞|名词|动词|形容词|副词|叹词|명사|동사|형용사|부사|감탄사|대명사|조사|和語の漢字表記)/;

function extractWiktionaryExtract(
  raw: unknown,
  sectionHeaders: string[],
  targetScriptRe: RegExp,
  query: string,
): {
  partOfSpeech?: string;
  definitionL2?: string;
  example?: string;
  ipa?: string;
  isKanjiAliasStub?: boolean;
} {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const pages = (raw as { query?: { pages?: Record<string, { extract?: string }> } }).query?.pages;
  if (!pages) {
    return {};
  }
  const firstPage = Object.values(pages)[0];
  const extract = firstPage?.extract;
  if (typeof extract !== 'string' || !extract.trim()) {
    return {};
  }

  // Extract the target language section if == Header == markers exist
  let scopedText = extract;
  const h2Matches = Array.from(extract.matchAll(/^==\s*([^=]+?)\s*==$/gm));
  if (h2Matches.length > 0) {
    const foundIdx = h2Matches.findIndex((m) =>
      sectionHeaders.some((hdr) => (m[1] ?? '').trim().includes(hdr)),
    );
    if (foundIdx === -1) {
      return {};
    }
    const startIdx = h2Matches[foundIdx]!.index ?? 0;
    const endIdx = h2Matches[foundIdx + 1]?.index ?? extract.length;
    scopedText = extract.slice(startIdx, endIdx);
  }

  const ipaMatch = /IPA[^:\n]*:\s*(\[[^\]]+\]|\/[^/\n]+\/)/i.exec(scopedText);
  const ipa = ipaMatch?.[1]?.trim();

  let currentPos: string | undefined;
  let inSkipSection = false;
  let isKanjiAliasStub = false;
  const candidateLines: Array<{ pos?: string; text: string }> = [];

  for (const rawLine of scopedText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const headingMatch = /^={2,5}\s*([^=]+?)\s*={2,5}$/.exec(line);
    if (headingMatch) {
      const heading = (headingMatch[1] ?? '').trim();
      if (heading.includes('漢字表記')) {
        isKanjiAliasStub = true;
      }
      if (WIKI_SKIP_SECTION_RE.test(heading)) {
        inSkipSection = true;
        continue;
      }
      inSkipSection = false;
      const posHit = WIKI_POS_SECTION_RE.exec(heading);
      if (posHit) {
        currentPos = mapPosToVi(posHit[1]);
      }
      continue;
    }
    if (inSkipSection) {
      continue;
    }
    if (
      (line.startsWith('(') && line.endsWith(')') && line.length < 35) ||
      /^(→|※|注)/.test(line) ||
      line === query ||
      /^\S+\s*\([^)]+\)$/.test(line) ||
      (line.includes('【') && line.includes('】') && line.length < 40) ||
      /IPA\s*\(|발음\s*:|표준어|東京式|京阪式/.test(line) ||
      /の漢字表記。?$/.test(line) ||
      (line.includes('―') && line.length < 35)
    ) {
      if (/の漢字表記。?$/.test(line)) {
        isKanjiAliasStub = true;
      }
      continue;
    }
    if (!targetScriptRe.test(line)) {
      continue;
    }
    // Strip ZH example pinyin tail if needed, or clean line
    const cleaned = cleanText(
      line.replace(/^[\d.\-*•\s]+/, '').replace(/\s*\[漢語拼音\]|\s*\[現代標準漢語[^\]]*\]/g, ''),
      220,
    );
    if (cleaned && cleaned.length >= 4 && cleaned !== query) {
      candidateLines.push({ ...(currentPos ? { pos: currentPos } : {}), text: cleaned });
    }
  }

  const posScopedLines = candidateLines.filter((item) => Boolean(item.pos));
  const pool = posScopedLines.length > 0 ? posScopedLines : candidateLines;
  const definition = pool[0];
  let example: string | undefined;
  for (let i = 1; i < pool.length; i += 1) {
    const txt = pool[i]!.text;
    // Prefer lines containing the queried term or typical sentence punctuation
    if (txt.includes(query) || /[。？！.?!]$/.test(txt)) {
      // Strip zh wiktionary "EX ― pinyin" format to keep clean L2 example
      example = cleanText(txt.split(/\s*―\s*/)[0], 160);
      break;
    }
  }

  return {
    ...(definition?.pos
      ? { partOfSpeech: definition.pos }
      : currentPos
        ? { partOfSpeech: currentPos }
        : {}),
    ...(definition ? { definitionL2: definition.text } : {}),
    ...(example ? { example } : {}),
    ...(ipa ? { ipa } : {}),
    ...(isKanjiAliasStub ? { isKanjiAliasStub } : {}),
  };
}

async function resolveTranslationPairs(
  fetchFn: typeof fetch,
  sl: string,
  definitionL2?: string,
  example?: string,
): Promise<{ meaningDetailVi?: string; exampleVi?: string }> {
  const partsToTranslate: string[] = [];
  if (definitionL2) partsToTranslate.push(definitionL2);
  if (example) partsToTranslate.push(example);
  if (partsToTranslate.length === 0) {
    return {};
  }
  const SEP = '\n|||\n';
  const joined = partsToTranslate.join(SEP);
  const res = await fetchGtrans(fetchFn, sl, 'vi', joined);
  if (!res?.translatedText) {
    return {};
  }
  const split = res.translatedText.split(/\s*\|\|\|\s*/);
  let idx = 0;
  let meaningDetailVi: string | undefined;
  let exampleVi: string | undefined;
  if (definitionL2) {
    meaningDetailVi = cleanText(split[idx], 240);
    idx += 1;
  }
  if (example && idx < split.length) {
    exampleVi = cleanText(split[idx], 220);
  }
  return {
    ...(meaningDetailVi ? { meaningDetailVi } : {}),
    ...(exampleVi ? { exampleVi } : {}),
  };
}

async function lookupEnglish(
  fetchFn: typeof fetch,
  q: string,
): Promise<EdgeDictionaryPayload | null> {
  const [gtransVi, dictDevRaw, freeDictRaw] = await Promise.all([
    fetchGtrans(fetchFn, 'en', 'vi', q),
    fetchJsonSafe(
      fetchFn,
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(q)}`,
    ),
    fetchJsonSafe(
      fetchFn,
      `https://freedictionaryapi.com/api/v1/entries/en/${encodeURIComponent(q)}`,
    ),
  ]);

  const dictDev = parseDictApiDev(dictDevRaw);
  const freeDict = parseFreeDictApiResult(freeDictRaw);

  const l2Source =
    dictDev.definitions.length > 0
      ? dictDev
      : freeDict.definitions.length > 0
        ? freeDict
        : {
            phonetics: undefined,
            partOfSpeech: gtransVi?.mdDefs[0]?.partOfSpeech,
            definitions: gtransVi?.mdDefs ?? [],
            synonyms: [],
          };

  const primaryDef = l2Source.definitions[0];
  const example = primaryDef?.example ?? gtransVi?.examples[0];
  const phonetics = dictDev.phonetics ?? freeDict.phonetics ?? gtransVi?.romanization;
  const partOfSpeech = l2Source.partOfSpeech ?? gtransVi?.bdSenses[0]?.partOfSpeech;

  const meaningViParts: string[] = [];
  if (gtransVi?.translatedText) meaningViParts.push(gtransVi.translatedText);
  if (
    gtransVi?.bdPrimaryJoined &&
    gtransVi.bdPrimaryJoined.toLowerCase() !== gtransVi.translatedText?.toLowerCase()
  ) {
    meaningViParts.push(gtransVi.bdPrimaryJoined);
  }
  const meaningVi = cleanText(meaningViParts.join(' — '), 200);
  if (!meaningVi && !primaryDef?.definition) {
    return null;
  }

  const { meaningDetailVi, exampleVi } = await resolveTranslationPairs(
    fetchFn,
    'en',
    primaryDef?.definition,
    example,
  );

  const finalMeaningVi = meaningVi ?? meaningDetailVi;
  if (!finalMeaningVi) {
    return null;
  }

  const senses: DictionarySensePayload[] = [];
  const maxSenses = Math.max(gtransVi?.bdSenses.length ?? 0, l2Source.definitions.length);
  for (let i = 0; i < Math.min(4, maxSenses); i += 1) {
    const bd = gtransVi?.bdSenses[i];
    const l2 = l2Source.definitions[i];
    const pos = l2?.partOfSpeech ?? bd?.partOfSpeech;
    if (bd?.meaningVi || l2?.definition) {
      senses.push({
        ...(pos ? { partOfSpeech: pos } : {}),
        ...(bd?.meaningVi ? { meaningVi: bd.meaningVi } : {}),
        ...(l2?.definition ? { definitionL2: l2.definition } : {}),
        ...(l2?.example ? { example: l2.example } : {}),
      });
    }
  }

  return {
    phrase: q,
    ...(phonetics ? { phonetics } : {}),
    meaningVi: finalMeaningVi,
    ...(meaningDetailVi && meaningDetailVi.toLowerCase() !== finalMeaningVi.toLowerCase()
      ? { meaningDetailVi }
      : {}),
    ...(primaryDef?.definition ? { definitionL2: primaryDef.definition } : {}),
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(example ? { example } : {}),
    ...(exampleVi ? { exampleVi } : {}),
    ...(senses.length > 0 ? { senses } : {}),
    ...(l2Source.synonyms.length > 0 ? { synonyms: l2Source.synonyms } : {}),
  };
}

async function lookupJapanese(
  fetchFn: typeof fetch,
  q: string,
): Promise<EdgeDictionaryPayload | null> {
  const [gtransVi, jishoRaw, jaWikiRaw] = await Promise.all([
    fetchGtrans(fetchFn, 'ja', 'vi', q),
    fetchJsonSafe(
      fetchFn,
      `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(q)}`,
    ),
    fetchJsonSafe(
      fetchFn,
      `https://ja.wiktionary.org/w/api.php?action=query&titles=${encodeURIComponent(q)}&prop=extracts&explaintext=1&exchars=1600&format=json`,
    ),
  ]);

  let jishoReading: string | undefined;
  let jlptOrLevel: string | undefined;
  let jishoPos: string | undefined;
  let jishoEnglishGloss: string | undefined;

  if (
    jishoRaw &&
    typeof jishoRaw === 'object' &&
    Array.isArray((jishoRaw as { data?: unknown }).data)
  ) {
    const entries = (jishoRaw as { data: Array<Record<string, unknown>> }).data;
    const exact =
      entries.find(
        (e) =>
          Array.isArray(e.japanese) &&
          e.japanese.some((j: Record<string, unknown>) => j.word === q || j.reading === q),
      ) ?? entries[0];
    if (exact) {
      if (
        Array.isArray(exact.japanese) &&
        exact.japanese[0] &&
        typeof exact.japanese[0] === 'object'
      ) {
        const jp0 = exact.japanese[0] as { reading?: unknown };
        if (typeof jp0.reading === 'string' && jp0.reading.trim()) {
          jishoReading = jp0.reading.trim();
        }
      }
      if (Array.isArray(exact.jlpt) && typeof exact.jlpt[0] === 'string') {
        jlptOrLevel = exact.jlpt[0].replace(/^jlpt-/i, 'JLPT ').toUpperCase();
      }
      if (Array.isArray(exact.senses) && exact.senses[0] && typeof exact.senses[0] === 'object') {
        const s0 = exact.senses[0] as { parts_of_speech?: unknown; english_definitions?: unknown };
        if (Array.isArray(s0.parts_of_speech) && typeof s0.parts_of_speech[0] === 'string') {
          jishoPos = mapPosToVi(s0.parts_of_speech[0]);
        }
        if (Array.isArray(s0.english_definitions)) {
          const defs = s0.english_definitions.filter((d): d is string => typeof d === 'string');
          if (defs.length > 0) {
            jishoEnglishGloss = defs.slice(0, 3).join('; ');
          }
        }
      }
    }
  }

  let jaWiki = extractWiktionaryExtract(jaWikiRaw, ['日本語'], /[\u3040-\u30ff\u4e00-\u9faf]/, q);
  if ((!jaWiki.definitionL2 || jaWiki.isKanjiAliasStub) && jishoReading && jishoReading !== q) {
    const kanaWikiRaw = await fetchJsonSafe(
      fetchFn,
      `https://ja.wiktionary.org/w/api.php?action=query&titles=${encodeURIComponent(jishoReading)}&prop=extracts&explaintext=1&exchars=1600&format=json`,
    );
    const kanaParsed = extractWiktionaryExtract(
      kanaWikiRaw,
      ['日本語'],
      /[\u3040-\u30ff\u4e00-\u9faf]/,
      jishoReading,
    );
    if (kanaParsed.definitionL2) {
      jaWiki = {
        ...jaWiki,
        ...kanaParsed,
        partOfSpeech: kanaParsed.partOfSpeech ?? jaWiki.partOfSpeech,
      };
    }
  }

  const phoneticsParts: string[] = [];
  if (jishoReading && jishoReading !== q) phoneticsParts.push(jishoReading);
  if (gtransVi?.romanization) phoneticsParts.push(gtransVi.romanization);
  if (phoneticsParts.length === 0 && jaWiki.ipa) phoneticsParts.push(jaWiki.ipa);
  const phonetics = phoneticsParts.length > 0 ? phoneticsParts.join(' · ') : undefined;

  const partOfSpeech = jaWiki.partOfSpeech ?? jishoPos ?? gtransVi?.bdSenses[0]?.partOfSpeech;
  const meaningVi = cleanText(
    gtransVi?.translatedText &&
      gtransVi?.bdPrimaryJoined &&
      gtransVi.bdPrimaryJoined.toLowerCase() !== gtransVi.translatedText.toLowerCase()
      ? `${gtransVi.translatedText} — ${gtransVi.bdPrimaryJoined}`
      : (gtransVi?.translatedText ?? gtransVi?.bdPrimaryJoined),
    200,
  );
  if (!meaningVi && !jaWiki.definitionL2 && !jishoEnglishGloss) {
    return null;
  }

  const { meaningDetailVi, exampleVi } = await resolveTranslationPairs(
    fetchFn,
    'ja',
    jaWiki.definitionL2,
    jaWiki.example,
  );

  let finalMeaningVi = meaningVi ?? meaningDetailVi;
  if (!finalMeaningVi && jishoEnglishGloss) {
    const fallbackVi = await fetchGtrans(fetchFn, 'en', 'vi', jishoEnglishGloss);
    finalMeaningVi = cleanText(fallbackVi?.translatedText, 180);
  }
  if (!finalMeaningVi) {
    return null;
  }

  return {
    phrase: q,
    ...(phonetics ? { phonetics } : {}),
    meaningVi: finalMeaningVi,
    ...(meaningDetailVi && meaningDetailVi.toLowerCase() !== finalMeaningVi.toLowerCase()
      ? { meaningDetailVi }
      : {}),
    ...(jaWiki.definitionL2 ? { definitionL2: jaWiki.definitionL2 } : {}),
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(jaWiki.example ? { example: jaWiki.example } : {}),
    ...(exampleVi ? { exampleVi } : {}),
    ...(gtransVi?.bdSenses.length ? { senses: gtransVi.bdSenses.slice(0, 4) } : {}),
    ...(jlptOrLevel ? { jlptOrLevel } : {}),
  };
}

async function lookupChineseOrKorean(
  fetchFn: typeof fetch,
  lang: 'zh' | 'ko',
  q: string,
): Promise<EdgeDictionaryPayload | null> {
  const sl = GTRANS_SL[lang];
  const wikiHost = lang === 'zh' ? 'zh.wiktionary.org' : 'ko.wiktionary.org';
  const sectionHeaders = lang === 'zh' ? ['漢語', '汉语', '中文'] : ['한국어'];
  const scriptRe = lang === 'zh' ? /[\u4e00-\u9fff]/ : /[\uac00-\ud7af\u1100-\u11ff]/;

  const [gtransVi, wikiRaw, freeDictRaw] = await Promise.all([
    fetchGtrans(fetchFn, sl, 'vi', q),
    fetchJsonSafe(
      fetchFn,
      `https://${wikiHost}/w/api.php?action=query&titles=${encodeURIComponent(q)}&prop=extracts&explaintext=1&exchars=1600&format=json`,
    ),
    fetchJsonSafe(
      fetchFn,
      `https://freedictionaryapi.com/api/v1/entries/${lang}/${encodeURIComponent(q)}`,
    ),
  ]);

  const wiki = extractWiktionaryExtract(wikiRaw, sectionHeaders, scriptRe, q);
  const freeDict = parseFreeDictApiResult(freeDictRaw);

  const phoneticsParts: string[] = [];
  if (gtransVi?.romanization) phoneticsParts.push(gtransVi.romanization);
  const ipaCandidate = wiki.ipa ?? freeDict.phonetics;
  if (ipaCandidate && ipaCandidate !== gtransVi?.romanization) {
    phoneticsParts.push(ipaCandidate);
  }
  const phonetics = phoneticsParts.length > 0 ? phoneticsParts.join(' · ') : undefined;

  const partOfSpeech =
    wiki.partOfSpeech ?? freeDict.partOfSpeech ?? gtransVi?.bdSenses[0]?.partOfSpeech;
  const example = wiki.example ?? freeDict.definitions[0]?.example;
  const definitionL2 = wiki.definitionL2;

  const meaningVi = cleanText(
    gtransVi?.translatedText &&
      gtransVi?.bdPrimaryJoined &&
      gtransVi.bdPrimaryJoined.toLowerCase() !== gtransVi.translatedText.toLowerCase()
      ? `${gtransVi.translatedText} — ${gtransVi.bdPrimaryJoined}`
      : (gtransVi?.translatedText ?? gtransVi?.bdPrimaryJoined),
    200,
  );
  if (!meaningVi && !definitionL2) {
    return null;
  }

  const { meaningDetailVi, exampleVi } = await resolveTranslationPairs(
    fetchFn,
    sl,
    definitionL2,
    example,
  );

  const finalMeaningVi = meaningVi ?? meaningDetailVi;
  if (!finalMeaningVi) {
    return null;
  }

  return {
    phrase: q,
    ...(phonetics ? { phonetics } : {}),
    meaningVi: finalMeaningVi,
    ...(meaningDetailVi && meaningDetailVi.toLowerCase() !== finalMeaningVi.toLowerCase()
      ? { meaningDetailVi }
      : {}),
    ...(definitionL2 ? { definitionL2 } : {}),
    ...(partOfSpeech ? { partOfSpeech } : {}),
    ...(example ? { example } : {}),
    ...(exampleVi ? { exampleVi } : {}),
    ...(gtransVi?.bdSenses.length ? { senses: gtransVi.bdSenses.slice(0, 4) } : {}),
    ...(freeDict.synonyms.length > 0 ? { synonyms: freeDict.synonyms } : {}),
  };
}

/**
 * Handles GET `/api/dictionary?lang=en|zh|ja|ko&q=<phrase>` without calling Gemini AI.
 * Aggregates monolingual Wiktionary/FreeDictionary/Jisho definitions plus Vietnamese meanings,
 * with 7-day Cloudflare Edge caching.
 */
export async function handleDictionaryRequest(
  request: Request,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<Response> {
  if (request.method.toUpperCase() !== 'GET') {
    return jsonResponse({ code: 'METHOD_NOT_ALLOWED' }, 405, {
      Allow: 'GET',
      'Cache-Control': 'no-store',
    });
  }

  const reqUrl = new URL(request.url);
  const langParam = (reqUrl.searchParams.get('lang') ?? '').trim().toLowerCase() as SupportedLang;
  const query = (reqUrl.searchParams.get('q') ?? '').trim().replace(/\s+/g, ' ');

  if (!VALID_LANGS.has(langParam)) {
    return jsonResponse(
      { code: 'INVALID_LANG', message: 'Supported lang values: en, zh, ja, ko.' },
      400,
      { 'Cache-Control': 'no-store' },
    );
  }
  if (!query || query.length > 120) {
    return jsonResponse(
      { code: 'INVALID_QUERY', message: 'Query parameter q must be 1..120 characters.' },
      400,
      { 'Cache-Control': 'no-store' },
    );
  }

  const useEdgeCache = typeof caches !== 'undefined' && fetchFn === globalThis.fetch;
  const edgeCache = useEdgeCache
    ? ((caches as unknown as { default?: Cache }).default ?? null)
    : null;
  const cacheKey = new Request(
    `${reqUrl.origin}${reqUrl.pathname}?lang=${langParam}&q=${encodeURIComponent(query)}`,
    { method: 'GET' },
  );

  if (edgeCache) {
    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      // Ignore Edge cache match errors
    }
  }

  let payload: EdgeDictionaryPayload | null = null;
  if (langParam === 'en') {
    payload = await lookupEnglish(fetchFn, query);
  } else if (langParam === 'ja') {
    payload = await lookupJapanese(fetchFn, query);
  } else {
    payload = await lookupChineseOrKorean(fetchFn, langParam, query);
  }

  if (!payload) {
    return jsonResponse({ code: 'NOT_FOUND', message: 'Dictionary entry not found.' }, 404, {
      'Cache-Control': 'no-store',
    });
  }

  const response = jsonResponse(payload, 200, { 'Cache-Control': EDGE_CACHE_CONTROL });
  if (edgeCache) {
    try {
      await edgeCache.put(cacheKey, response.clone());
    } catch {
      // Ignore Edge cache write errors
    }
  }
  return response;
}

/** Cloudflare Pages Functions GET handler for `/api/dictionary`. */
export const onRequestGet = (context: { request: Request }): Promise<Response> =>
  handleDictionaryRequest(context.request);
