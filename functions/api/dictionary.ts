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
const WIKI_USER_AGENT = 'LingoLive/0.3.0 (https://lingo-live-ea1.pages.dev)';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const UPSTREAM_TIMEOUT_MS = 4000;
const EDGE_CACHE_CONTROL = 'public, max-age=604800, stale-while-revalidate=86400';
const SHORT_CACHE_CONTROL = 'public, max-age=300';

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

type UpstreamDiag = Record<string, string>;

interface LookupOutcome {
  payload: EdgeDictionaryPayload;
  degraded?: boolean;
}

function recordDiag(diag: UpstreamDiag | undefined, key: string, status: string): void {
  if (!diag) {
    return;
  }
  if (!diag[key] || status === '200') {
    diag[key] = status;
  }
}

function formatDiagHeader(diag: UpstreamDiag): string {
  return Object.entries(diag)
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
}

async function fetchJsonDiag(
  fetchFn: typeof fetch,
  url: string,
  sourceKey: string,
  diag?: UpstreamDiag,
  options?: {
    timeoutMs?: number;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    userAgent?: string;
  },
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? UPSTREAM_TIMEOUT_MS);
  const defaultUa = url.includes('.wiktionary.org') ? WIKI_USER_AGENT : BROWSER_USER_AGENT;
  try {
    const res = await fetchFn(url, {
      method: options?.method ?? 'GET',
      headers: {
        'User-Agent': options?.userAgent ?? defaultUa,
        Accept: 'application/json',
        ...options?.headers,
      },
      ...(options?.body !== undefined ? { body: options.body } : {}),
      signal: controller.signal,
    });
    recordDiag(diag, sourceKey, String(res.status));
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as unknown;
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    recordDiag(diag, sourceKey, isAbort ? 'timeout' : 'err');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isUnhelpfulTranslation(translated: string, sourceText: string, sl: string): boolean {
  const t = translated.trim();
  if (!t) {
    return true;
  }
  if (/QUERY LENGTH LIMIT EXCEEDED|MYMEMORY WARNING/i.test(t)) {
    return true;
  }
  if (
    sl !== 'vi' &&
    sourceText.trim().length > 3 &&
    t.toLowerCase() === sourceText.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

async function fetchClients5Translate(
  fetchFn: typeof fetch,
  sl: string,
  tl: string,
  text: string,
  diag?: UpstreamDiag,
): Promise<string | null> {
  const url =
    `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(sl)}` +
    `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
  const raw = await fetchJsonDiag(fetchFn, url, 'clients5', diag);
  if (!Array.isArray(raw) || raw.length === 0) {
    return null;
  }
  const chunks: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      chunks.push(item);
    } else if (Array.isArray(item) && typeof item[0] === 'string') {
      chunks.push(item[0]);
    }
  }
  const joined = cleanText(chunks.join(' '), 240);
  if (!joined || isUnhelpfulTranslation(joined, text, sl)) {
    return null;
  }
  return joined;
}

async function fetchMyMemoryTranslate(
  fetchFn: typeof fetch,
  sl: string,
  tl: string,
  text: string,
  diag?: UpstreamDiag,
): Promise<string | null> {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 450) {
    return null;
  }
  const url =
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}` +
    `&langpair=${encodeURIComponent(sl)}|${encodeURIComponent(tl)}`;
  const raw = await fetchJsonDiag(fetchFn, url, 'mymemory', diag);
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as {
    responseStatus?: unknown;
    responseData?: { translatedText?: unknown; match?: unknown };
    matches?: Array<{
      segment?: unknown;
      translation?: unknown;
      match?: unknown;
      'created-by'?: unknown;
    }>;
  };
  if (typeof obj.responseStatus === 'number' && obj.responseStatus >= 400) {
    return null;
  }

  let candidate =
    typeof obj.responseData?.translatedText === 'string' ? obj.responseData.translatedText : '';
  const primaryMatch = typeof obj.responseData?.match === 'number' ? obj.responseData.match : 1;

  if (primaryMatch < 0.7 && Array.isArray(obj.matches)) {
    const lowerSource = trimmed.toLowerCase();
    const betterMatch = obj.matches.find(
      (m) =>
        typeof m.translation === 'string' &&
        ((typeof m.match === 'number' &&
          m.match >= 0.85 &&
          typeof m.segment === 'string' &&
          m.segment.trim().toLowerCase() === lowerSource) ||
          m['created-by'] === 'MT!'),
    );
    if (betterMatch && typeof betterMatch.translation === 'string') {
      candidate = betterMatch.translation;
    }
  }

  const cleaned = cleanText(candidate, 240);
  if (!cleaned || isUnhelpfulTranslation(cleaned, trimmed, sl)) {
    return null;
  }
  return cleaned;
}

async function translateViaFallback(
  fetchFn: typeof fetch,
  sl: string,
  text: string,
  diag?: UpstreamDiag,
): Promise<string | null> {
  const c5 = await fetchClients5Translate(fetchFn, sl, 'vi', text, diag);
  if (c5) {
    return c5;
  }
  return fetchMyMemoryTranslate(fetchFn, sl, 'vi', text, diag);
}

interface MaziiParsed {
  shortMean?: string;
  phonetic?: string;
  partOfSpeech?: string;
  jlptOrLevel?: string;
  senses: DictionarySensePayload[];
  example?: string;
  exampleVi?: string;
  synonyms: string[];
}

async function fetchMaziiJaVi(
  fetchFn: typeof fetch,
  query: string,
  diag?: UpstreamDiag,
): Promise<MaziiParsed | null> {
  const raw = await fetchJsonDiag(fetchFn, 'https://mazii.net/api/search', 'mazii', diag, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dict: 'javi', type: 'word', query, page: 1 }),
  });
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { data?: unknown }).data)) {
    return null;
  }
  const items = (raw as { data: Array<Record<string, unknown>> }).data;
  if (items.length === 0) {
    return null;
  }
  const item = items.find((d) => d.word === query || d.phonetic === query) ?? items[0];
  if (!item) {
    return null;
  }

  let shortMean: string | undefined;
  if (typeof item.short_mean === 'string' && item.short_mean.trim()) {
    const parts = item.short_mean
      .split(/[;；]/)
      .map((p) => p.trim())
      .filter(Boolean);
    shortMean = cleanText(parts.slice(0, 4).join('; '), 180);
  }

  const phonetic = typeof item.phonetic === 'string' ? cleanText(item.phonetic, 80) : undefined;
  let jlptOrLevel: string | undefined;
  if (Array.isArray(item.level) && typeof item.level[0] === 'string' && item.level[0].trim()) {
    const rawLvl = item.level[0].trim().toUpperCase();
    jlptOrLevel = /^N\d/.test(rawLvl) ? `JLPT ${rawLvl}` : rawLvl;
  }

  const senses: DictionarySensePayload[] = [];
  let example: string | undefined;
  let exampleVi: string | undefined;
  let primaryPos: string | undefined;

  if (Array.isArray(item.means)) {
    for (const m of item.means) {
      if (!m || typeof m !== 'object') {
        continue;
      }
      const mObj = m as {
        mean?: unknown;
        kind?: unknown;
        pos?: unknown;
        examples?: Array<{ content?: unknown; mean?: unknown }>;
      };
      const pos = mapPosToVi(
        typeof mObj.kind === 'string'
          ? mObj.kind
          : typeof mObj.pos === 'string'
            ? mObj.pos
            : undefined,
      );
      if (!primaryPos && pos) {
        primaryPos = pos;
      }
      const meanVi = typeof mObj.mean === 'string' ? cleanText(mObj.mean, 160) : undefined;
      const ex0 = Array.isArray(mObj.examples) ? mObj.examples[0] : undefined;
      const exContent = typeof ex0?.content === 'string' ? cleanText(ex0.content, 160) : undefined;
      const exMean = typeof ex0?.mean === 'string' ? cleanText(ex0.mean, 180) : undefined;
      if (!example && exContent) {
        example = exContent;
      }
      if (!exampleVi && exMean) {
        exampleVi = exMean;
      }
      if (meanVi) {
        senses.push({
          ...(pos ? { partOfSpeech: pos } : {}),
          meaningVi: meanVi,
          ...(exContent ? { example: exContent } : {}),
        });
      }
      if (senses.length >= 4) {
        break;
      }
    }
  }

  const synSet = new Set<string>();
  if (Array.isArray(item.synsets)) {
    for (const synGroup of item.synsets) {
      if (!synGroup || typeof synGroup !== 'object') {
        continue;
      }
      const sg = synGroup as { pos?: unknown; entry?: unknown };
      if (!primaryPos && typeof sg.pos === 'string') {
        primaryPos = mapPosToVi(sg.pos);
      }
      if (Array.isArray(sg.entry)) {
        for (const ent of sg.entry) {
          if (
            ent &&
            typeof ent === 'object' &&
            Array.isArray((ent as { synonym?: unknown }).synonym)
          ) {
            for (const s of (ent as { synonym: unknown[] }).synonym) {
              if (typeof s === 'string' && s.trim() && s.trim() !== query && synSet.size < 5) {
                synSet.add(s.trim());
              }
            }
          }
        }
      }
    }
  }

  if (!shortMean && senses.length === 0) {
    return null;
  }

  return {
    ...(shortMean ? { shortMean } : {}),
    ...(phonetic ? { phonetic } : {}),
    ...(primaryPos ? { partOfSpeech: primaryPos } : {}),
    ...(jlptOrLevel ? { jlptOrLevel } : {}),
    senses,
    ...(example ? { example } : {}),
    ...(exampleVi ? { exampleVi } : {}),
    synonyms: Array.from(synSet),
  };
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
  diag?: UpstreamDiag,
): Promise<GtransParsed | null> {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}` +
    `&tl=${encodeURIComponent(tl)}&dt=t&dt=bd&dt=md&dt=rm&dt=ex&q=${encodeURIComponent(query)}`;
  const raw = await fetchJsonDiag(fetchFn, url, 'gtrans', diag);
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
  romanization?: string;
  partOfSpeech?: string;
  definitions: Array<{ partOfSpeech?: string; definition: string; example?: string }>;
  synonyms: string[];
  viTranslations: string[];
} {
  const empty = { definitions: [], synonyms: [] as string[], viTranslations: [] as string[] };
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { entries?: unknown }).entries)) {
    return empty;
  }
  const entries = (raw as { entries: Array<Record<string, unknown>> }).entries;
  const definitions: Array<{ partOfSpeech?: string; definition: string; example?: string }> = [];
  const synSet = new Set<string>();
  const viSet = new Set<string>();
  let phonetics: string | undefined;
  let romanization: string | undefined;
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
    if (!romanization && Array.isArray(entry.forms)) {
      const rom = entry.forms.find((f): f is { word?: string; tags?: string[] } =>
        Boolean(
          f &&
          typeof f === 'object' &&
          Array.isArray((f as { tags?: unknown[] }).tags) &&
          (f as { tags: string[] }).tags.includes('romanization'),
        ),
      );
      if (rom?.word) {
        romanization = cleanText(rom.word, 60);
        if (!phonetics) {
          phonetics = romanization;
        }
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
        const sObj = sense as {
          definition?: unknown;
          examples?: unknown;
          synonyms?: unknown;
          translations?: unknown;
        };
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
        if (Array.isArray(sObj.translations)) {
          for (const tr of sObj.translations) {
            if (!tr || typeof tr !== 'object') {
              continue;
            }
            const tObj = tr as { language?: { code?: unknown }; word?: unknown };
            if (
              tObj.language?.code === 'vi' &&
              typeof tObj.word === 'string' &&
              tObj.word.trim() &&
              viSet.size < 6
            ) {
              const cleanedVi = cleanText(tObj.word, 80);
              if (cleanedVi) {
                viSet.add(cleanedVi);
              }
            }
          }
        }
        if (definitions.length >= 4 && viSet.size >= 6) {
          break;
        }
      }
    }
  }

  return {
    ...(phonetics ? { phonetics } : {}),
    ...(romanization ? { romanization } : {}),
    ...(primaryPos ? { partOfSpeech: primaryPos } : {}),
    definitions,
    synonyms: Array.from(synSet),
    viTranslations: Array.from(viSet),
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
    const isHeadwordParens =
      (line.startsWith(query) && line.length < query.length + 24 && /\([^)]+\)$/.test(line)) ||
      /^[\u3040-\u30ff]{1,12}\s*\([^)]+\)$/.test(line);
    if (
      (line.startsWith('(') && line.endsWith(')') && line.length < 35) ||
      /^(→|※|注)/.test(line) ||
      /^(어원|참조|참고|유사어|반의어|파생어|관용구|유의어|관련어|속담|활용|문형)\s*[:：]/.test(
        line,
      ) ||
      line === query ||
      isHeadwordParens ||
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
  diag?: UpstreamDiag,
  gtransAlreadyBlocked = false,
): Promise<{ meaningDetailVi?: string; exampleVi?: string }> {
  if (!definitionL2 && !example) {
    return {};
  }

  if (!gtransAlreadyBlocked) {
    const partsToTranslate: string[] = [];
    if (definitionL2) partsToTranslate.push(definitionL2);
    if (example) partsToTranslate.push(example);
    const SEP = '\n|||\n';
    const joined = partsToTranslate.join(SEP);
    const res = await fetchGtrans(fetchFn, sl, 'vi', joined, diag);
    if (res?.translatedText) {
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
      if (meaningDetailVi || exampleVi) {
        return {
          ...(meaningDetailVi ? { meaningDetailVi } : {}),
          ...(exampleVi ? { exampleVi } : {}),
        };
      }
    }
  }

  // Fallback: translate separately via Clients5 / MyMemory without delimiter injection
  const [defViRaw, exViRaw] = await Promise.all([
    definitionL2 ? translateViaFallback(fetchFn, sl, definitionL2, diag) : Promise.resolve(null),
    example ? translateViaFallback(fetchFn, sl, example, diag) : Promise.resolve(null),
  ]);
  const meaningDetailVi = defViRaw ? cleanText(defViRaw, 240) : undefined;
  const exampleVi = exViRaw ? cleanText(exViRaw, 220) : undefined;
  return {
    ...(meaningDetailVi ? { meaningDetailVi } : {}),
    ...(exampleVi ? { exampleVi } : {}),
  };
}

async function lookupEnglish(
  fetchFn: typeof fetch,
  q: string,
  diag?: UpstreamDiag,
): Promise<LookupOutcome | null> {
  const [gtransVi, dictDevRaw, freeDictRaw] = await Promise.all([
    fetchGtrans(fetchFn, 'en', 'vi', q, diag),
    fetchJsonDiag(
      fetchFn,
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(q)}`,
      'dictdev',
      diag,
    ),
    fetchJsonDiag(
      fetchFn,
      `https://freedictionaryapi.com/api/v1/entries/en/${encodeURIComponent(q)}?translations=true`,
      'freedict',
      diag,
    ),
  ]);

  const gtransBlocked = Boolean(diag?.gtrans && diag.gtrans !== '200');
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
  let meaningVi = cleanText(meaningViParts.join(' — '), 200);
  if (!meaningVi && freeDict.viTranslations.length > 0) {
    meaningVi = cleanText(freeDict.viTranslations.slice(0, 4).join(', '), 200);
  }

  const [fallbackQVi, pairs] = await Promise.all([
    !meaningVi ? translateViaFallback(fetchFn, 'en', q, diag) : Promise.resolve(null),
    resolveTranslationPairs(fetchFn, 'en', primaryDef?.definition, example, diag, gtransBlocked),
  ]);
  if (!meaningVi && fallbackQVi) {
    meaningVi = cleanText(fallbackQVi, 200);
  }

  const { meaningDetailVi, exampleVi } = pairs;
  const resolvedVi = meaningVi ?? meaningDetailVi;
  const fallbackL2 = primaryDef?.definition;

  if (!resolvedVi && !fallbackL2) {
    return null;
  }

  const degraded = !resolvedVi;
  const finalMeaningVi = resolvedVi ?? fallbackL2!;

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
  if (senses.length === 0 && freeDict.viTranslations.length > 0) {
    senses.push({
      ...(partOfSpeech ? { partOfSpeech } : {}),
      meaningVi: freeDict.viTranslations.slice(0, 4).join(', '),
      ...(primaryDef?.definition ? { definitionL2: primaryDef.definition } : {}),
    });
  }

  return {
    degraded,
    payload: {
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
    },
  };
}

async function lookupJapanese(
  fetchFn: typeof fetch,
  q: string,
  diag?: UpstreamDiag,
): Promise<LookupOutcome | null> {
  const [gtransVi, jishoRaw, jaWikiRaw, mazii] = await Promise.all([
    fetchGtrans(fetchFn, 'ja', 'vi', q, diag),
    fetchJsonDiag(
      fetchFn,
      `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(q)}`,
      'jisho',
      diag,
    ),
    fetchJsonDiag(
      fetchFn,
      `https://ja.wiktionary.org/w/api.php?action=query&titles=${encodeURIComponent(q)}&prop=extracts&explaintext=1&exchars=1200&format=json`,
      'jawiki',
      diag,
    ),
    fetchMaziiJaVi(fetchFn, q, diag),
  ]);

  const gtransBlocked = Boolean(diag?.gtrans && diag.gtrans !== '200');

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
  const kanaLookup = jishoReading ?? mazii?.phonetic;
  if ((!jaWiki.definitionL2 || jaWiki.isKanjiAliasStub) && kanaLookup && kanaLookup !== q) {
    const kanaWikiRaw = await fetchJsonDiag(
      fetchFn,
      `https://ja.wiktionary.org/w/api.php?action=query&titles=${encodeURIComponent(kanaLookup)}&prop=extracts&explaintext=1&exchars=1200&format=json`,
      'jawiki',
      diag,
    );
    const kanaParsed = extractWiktionaryExtract(
      kanaWikiRaw,
      ['日本語'],
      /[\u3040-\u30ff\u4e00-\u9faf]/,
      kanaLookup,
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
  const reading = jishoReading ?? mazii?.phonetic;
  if (reading && reading !== q) phoneticsParts.push(reading);
  if (gtransVi?.romanization) phoneticsParts.push(gtransVi.romanization);
  if (phoneticsParts.length === 0 && jaWiki.ipa) phoneticsParts.push(jaWiki.ipa);
  const phonetics = phoneticsParts.length > 0 ? phoneticsParts.join(' · ') : undefined;

  const partOfSpeech =
    jaWiki.partOfSpeech ?? mazii?.partOfSpeech ?? jishoPos ?? gtransVi?.bdSenses[0]?.partOfSpeech;
  const finalJlpt = jlptOrLevel ?? mazii?.jlptOrLevel;

  const gtransMeaning = cleanText(
    gtransVi?.translatedText &&
      gtransVi?.bdPrimaryJoined &&
      gtransVi.bdPrimaryJoined.toLowerCase() !== gtransVi.translatedText.toLowerCase()
      ? `${gtransVi.translatedText} — ${gtransVi.bdPrimaryJoined}`
      : (gtransVi?.translatedText ?? gtransVi?.bdPrimaryJoined),
    200,
  );
  let meaningVi = mazii?.shortMean ?? gtransMeaning;
  if (
    mazii?.shortMean &&
    gtransVi?.translatedText &&
    !mazii.shortMean.toLowerCase().includes(gtransVi.translatedText.toLowerCase()) &&
    mazii.shortMean.length < 100
  ) {
    meaningVi = cleanText(`${gtransVi.translatedText} — ${mazii.shortMean}`, 200);
  }

  const example = jaWiki.example ?? mazii?.example;
  const [fallbackQVi, pairs] = await Promise.all([
    !meaningVi ? translateViaFallback(fetchFn, 'ja', q, diag) : Promise.resolve(null),
    resolveTranslationPairs(
      fetchFn,
      'ja',
      jaWiki.definitionL2,
      jaWiki.example,
      diag,
      gtransBlocked,
    ),
  ]);
  if (!meaningVi && fallbackQVi) {
    meaningVi = cleanText(fallbackQVi, 200);
  }

  const { meaningDetailVi } = pairs;
  const exampleVi = pairs.exampleVi ?? mazii?.exampleVi;

  let resolvedVi = meaningVi ?? meaningDetailVi;
  if (!resolvedVi && jishoEnglishGloss) {
    const glossVi = gtransBlocked
      ? await translateViaFallback(fetchFn, 'en', jishoEnglishGloss, diag)
      : ((await fetchGtrans(fetchFn, 'en', 'vi', jishoEnglishGloss, diag))?.translatedText ??
        (await translateViaFallback(fetchFn, 'en', jishoEnglishGloss, diag)));
    if (glossVi) {
      resolvedVi = cleanText(glossVi, 180);
    }
  }

  const fallbackL2 = jaWiki.definitionL2 ?? jishoEnglishGloss;
  if (!resolvedVi && !fallbackL2) {
    return null;
  }

  const degraded = !resolvedVi;
  const finalMeaningVi = resolvedVi ?? fallbackL2!;

  const senses =
    mazii && mazii.senses.length > 0
      ? mazii.senses.slice(0, 4)
      : gtransVi?.bdSenses.length
        ? gtransVi.bdSenses.slice(0, 4)
        : [];
  const synonyms = mazii && mazii.synonyms.length > 0 ? mazii.synonyms : [];

  return {
    degraded,
    payload: {
      phrase: q,
      ...(phonetics ? { phonetics } : {}),
      meaningVi: finalMeaningVi,
      ...(meaningDetailVi && meaningDetailVi.toLowerCase() !== finalMeaningVi.toLowerCase()
        ? { meaningDetailVi }
        : {}),
      ...(jaWiki.definitionL2 ? { definitionL2: jaWiki.definitionL2 } : {}),
      ...(partOfSpeech ? { partOfSpeech } : {}),
      ...(example ? { example } : {}),
      ...(exampleVi ? { exampleVi } : {}),
      ...(senses.length > 0 ? { senses } : {}),
      ...(synonyms.length > 0 ? { synonyms } : {}),
      ...(finalJlpt ? { jlptOrLevel: finalJlpt } : {}),
    },
  };
}

async function lookupChineseOrKorean(
  fetchFn: typeof fetch,
  lang: 'zh' | 'ko',
  q: string,
  diag?: UpstreamDiag,
): Promise<LookupOutcome | null> {
  const sl = GTRANS_SL[lang];
  const wikiHost = lang === 'zh' ? 'zh.wiktionary.org' : 'ko.wiktionary.org';
  const wikiKey = lang === 'zh' ? 'zhwiki' : 'kowiki';
  const sectionHeaders = lang === 'zh' ? ['漢語', '汉语', '中文'] : ['한국어'];
  const scriptRe = lang === 'zh' ? /[\u4e00-\u9fff]/ : /[\uac00-\ud7af\u1100-\u11ff]/;

  const [gtransVi, wikiRaw, freeDictRaw] = await Promise.all([
    fetchGtrans(fetchFn, sl, 'vi', q, diag),
    fetchJsonDiag(
      fetchFn,
      `https://${wikiHost}/w/api.php?action=query&redirects=1&titles=${encodeURIComponent(q)}&prop=extracts&explaintext=1&exchars=1200&format=json`,
      wikiKey,
      diag,
    ),
    fetchJsonDiag(
      fetchFn,
      `https://freedictionaryapi.com/api/v1/entries/${lang}/${encodeURIComponent(q)}?translations=true`,
      'freedict',
      diag,
    ),
  ]);

  const gtransBlocked = Boolean(diag?.gtrans && diag.gtrans !== '200');
  let wiki = extractWiktionaryExtract(wikiRaw, sectionHeaders, scriptRe, q);
  let freeDict = parseFreeDictApiResult(freeDictRaw);

  // Follow Simplified -> Traditional soft redirects (`{{zh-see|會議}}`) on zh.wiktionary
  if (lang === 'zh' && !wiki.definitionL2) {
    const revRaw = await fetchJsonDiag(
      fetchFn,
      `https://zh.wiktionary.org/w/api.php?action=query&titles=${encodeURIComponent(q)}&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2`,
      'zhwiki_rev',
      diag,
    );
    const revPages = (
      revRaw as {
        query?: {
          pages?: Array<{ revisions?: Array<{ slots?: { main?: { content?: string } } }> }>;
        };
      } | null
    )?.query?.pages;
    const wikitext = revPages?.[0]?.revisions?.[0]?.slots?.main?.content;
    const seeMatch =
      typeof wikitext === 'string'
        ? /\{\{zh-see\|([^|}\]]+)|#(?:重定向|REDIRECT)\s*\[\[([^\]|#]+)/i.exec(wikitext)
        : null;
    const trad = (seeMatch?.[1] ?? seeMatch?.[2])?.trim();
    if (trad && trad !== q) {
      const [tradWikiRaw, tradFreeRaw] = await Promise.all([
        fetchJsonDiag(
          fetchFn,
          `https://zh.wiktionary.org/w/api.php?action=query&titles=${encodeURIComponent(trad)}&prop=extracts&explaintext=1&exchars=1200&format=json`,
          wikiKey,
          diag,
        ),
        freeDict.definitions.length === 0
          ? fetchJsonDiag(
              fetchFn,
              `https://freedictionaryapi.com/api/v1/entries/zh/${encodeURIComponent(trad)}?translations=true`,
              'freedict',
              diag,
            )
          : Promise.resolve(null),
      ]);
      const tradWiki = extractWiktionaryExtract(tradWikiRaw, sectionHeaders, scriptRe, trad);
      if (tradWiki.definitionL2) {
        wiki = {
          ...wiki,
          ...tradWiki,
          partOfSpeech: tradWiki.partOfSpeech ?? wiki.partOfSpeech,
          ipa: tradWiki.ipa ?? wiki.ipa,
        };
      }
      if (tradFreeRaw) {
        const tradFree = parseFreeDictApiResult(tradFreeRaw);
        if (tradFree.definitions.length > 0 || tradFree.viTranslations.length > 0) {
          freeDict = {
            ...freeDict,
            phonetics: freeDict.phonetics ?? tradFree.phonetics,
            romanization: freeDict.romanization ?? tradFree.romanization,
            partOfSpeech: freeDict.partOfSpeech ?? tradFree.partOfSpeech,
            definitions:
              freeDict.definitions.length > 0 ? freeDict.definitions : tradFree.definitions,
            synonyms: freeDict.synonyms.length > 0 ? freeDict.synonyms : tradFree.synonyms,
            viTranslations:
              freeDict.viTranslations.length > 0
                ? freeDict.viTranslations
                : tradFree.viTranslations,
          };
        }
      }
    }
  }

  const phoneticsParts: string[] = [];
  const rom = gtransVi?.romanization ?? freeDict.romanization;
  if (rom) phoneticsParts.push(rom);
  const ipaCandidate = wiki.ipa ?? freeDict.phonetics;
  if (ipaCandidate && ipaCandidate !== rom) {
    phoneticsParts.push(ipaCandidate);
  }
  const phonetics = phoneticsParts.length > 0 ? phoneticsParts.join(' · ') : undefined;

  const partOfSpeech =
    wiki.partOfSpeech ?? freeDict.partOfSpeech ?? gtransVi?.bdSenses[0]?.partOfSpeech;
  const example = wiki.example ?? freeDict.definitions[0]?.example;
  const definitionL2 = wiki.definitionL2 ?? freeDict.definitions[0]?.definition;

  let meaningVi = cleanText(
    gtransVi?.translatedText &&
      gtransVi?.bdPrimaryJoined &&
      gtransVi.bdPrimaryJoined.toLowerCase() !== gtransVi.translatedText.toLowerCase()
      ? `${gtransVi.translatedText} — ${gtransVi.bdPrimaryJoined}`
      : (gtransVi?.translatedText ?? gtransVi?.bdPrimaryJoined),
    200,
  );
  if (!meaningVi && freeDict.viTranslations.length > 0) {
    meaningVi = cleanText(freeDict.viTranslations.slice(0, 4).join(', '), 200);
  }

  const [fallbackQVi, pairs] = await Promise.all([
    !meaningVi ? translateViaFallback(fetchFn, sl, q, diag) : Promise.resolve(null),
    resolveTranslationPairs(fetchFn, sl, definitionL2, example, diag, gtransBlocked),
  ]);
  if (!meaningVi && fallbackQVi) {
    meaningVi = cleanText(fallbackQVi, 200);
  }

  const { meaningDetailVi, exampleVi } = pairs;
  const resolvedVi = meaningVi ?? meaningDetailVi;

  if (!resolvedVi && !definitionL2) {
    return null;
  }

  const degraded = !resolvedVi;
  const finalMeaningVi = resolvedVi ?? definitionL2!;

  const senses: DictionarySensePayload[] = gtransVi?.bdSenses.length
    ? gtransVi.bdSenses.slice(0, 4)
    : freeDict.viTranslations.length > 0
      ? [
          {
            ...(partOfSpeech ? { partOfSpeech } : {}),
            meaningVi: freeDict.viTranslations.slice(0, 4).join(', '),
            ...(definitionL2 ? { definitionL2 } : {}),
          },
        ]
      : [];

  return {
    degraded,
    payload: {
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
      ...(senses.length > 0 ? { senses } : {}),
      ...(freeDict.synonyms.length > 0 ? { synonyms: freeDict.synonyms } : {}),
    },
  };
}

/**
 * Handles GET `/api/dictionary?lang=en|zh|ja|ko&q=<phrase>` without calling Gemini AI.
 * Aggregates monolingual Wiktionary/FreeDictionary/Jisho/Mazii definitions plus Vietnamese meanings,
 * with multi-provider failover and Cloudflare Edge caching.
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

  const diag: UpstreamDiag = {};
  let outcome: LookupOutcome | null = null;
  if (langParam === 'en') {
    outcome = await lookupEnglish(fetchFn, query, diag);
  } else if (langParam === 'ja') {
    outcome = await lookupJapanese(fetchFn, query, diag);
  } else {
    outcome = await lookupChineseOrKorean(fetchFn, langParam, query, diag);
  }

  const diagHeader = formatDiagHeader(diag);

  if (!outcome) {
    return jsonResponse({ code: 'NOT_FOUND', message: 'Dictionary entry not found.' }, 404, {
      'Cache-Control': 'no-store',
      ...(diagHeader ? { 'X-Dict-Sources': diagHeader } : {}),
    });
  }

  const cacheControl = outcome.degraded ? SHORT_CACHE_CONTROL : EDGE_CACHE_CONTROL;
  const response = jsonResponse(outcome.payload, 200, {
    'Cache-Control': cacheControl,
    ...(diagHeader ? { 'X-Dict-Sources': diagHeader } : {}),
  });
  if (edgeCache && !outcome.degraded) {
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
