import { describe, expect, it, vi } from 'vitest';
import { handleDictionaryRequest } from '../../functions/api/dictionary';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

describe('/api/dictionary Cloudflare Pages Function', () => {
  it('enforces GET-only (405) and validates lang & query length (400)', async () => {
    const postRes = await handleDictionaryRequest(
      new Request('https://example.com/api/dictionary?lang=en&q=hello', { method: 'POST' }),
    );
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get('Allow')).toBe('GET');

    const badLangRes = await handleDictionaryRequest(
      new Request('https://example.com/api/dictionary?lang=fr&q=bonjour'),
    );
    expect(badLangRes.status).toBe(400);

    const emptyQRes = await handleDictionaryRequest(
      new Request('https://example.com/api/dictionary?lang=en&q=%20%20'),
    );
    expect(emptyQRes.status).toBe(400);

    const longQRes = await handleDictionaryRequest(
      new Request(`https://example.com/api/dictionary?lang=en&q=${'a'.repeat(121)}`),
    );
    expect(longQRes.status).toBe(400);
  });

  it('aggregates English monolingual definition, IPA, synonyms, Vietnamese translation & 7-day Cache-Control', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('translate.googleapis.com')) {
        if (decodeURIComponent(url).includes('|||')) {
          return makeJsonResponse([
            [['Lời chào thân mật khi ai đó đến.|||Bạn sẽ nhận được sự chào đón nồng nhiệt.']],
          ]);
        }
        return makeJsonResponse([
          [
            ['Chào mừng', 'welcome', null, null, 10],
            [null, null, null, 'ˈwelkəm'],
          ],
          [['exclamation', ['xin chào', 'hoan nghênh'], [], 'welcome', 1]],
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          [],
          [[['<b>welcome</b> home', null]]],
        ]);
      }
      if (url.includes('api.dictionaryapi.dev')) {
        return makeJsonResponse([
          {
            word: 'welcome',
            phonetic: '/ˈwɛlkəm/',
            meanings: [
              {
                partOfSpeech: 'exclamation',
                synonyms: ['greetings', 'hello'],
                definitions: [
                  {
                    definition: 'An instance of greeting someone gladly.',
                    example: 'You will receive a warm welcome.',
                  },
                ],
              },
            ],
          },
        ]);
      }
      return makeJsonResponse({}, 404);
    });

    const res = await handleDictionaryRequest(
      new Request('https://example.com/api/dictionary?lang=en&q=welcome'),
      mockFetch as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=604800');

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.phrase).toBe('welcome');
    expect(body.phonetics).toBe('/ˈwɛlkəm/');
    expect(body.partOfSpeech).toBe('Thán từ');
    expect(body.meaningVi).toContain('Chào mừng');
    expect(body.definitionL2).toBe('An instance of greeting someone gladly.');
    expect(body.meaningDetailVi).toBe('Lời chào thân mật khi ai đó đến.');
    expect(body.example).toBe('You will receive a warm welcome.');
    expect(body.exampleVi).toBe('Bạn sẽ nhận được sự chào đón nồng nhiệt.');
    expect(body.synonyms).toEqual(['greetings', 'hello']);
  });

  it('follows Japanese Kanji alias stubs to Kana Wiktionary entries and extracts JLPT badge + Japanese definition', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('translate.googleapis.com')) {
        if (url.includes('|||')) {
          return makeJsonResponse([
            [['Nhai và nuốt thức ăn bằng miệng.|||Sáng nay tôi đã ăn 2 lát bánh mì.']],
          ]);
        }
        return makeJsonResponse([
          [
            ['ăn', '食べる', null, null, 10],
            [null, null, null, 'Taberu'],
          ],
          [['verb', ['ăn', 'dùng bữa'], [], '食べる', 1]],
        ]);
      }
      if (url.includes('jisho.org')) {
        return makeJsonResponse({
          data: [
            {
              japanese: [{ word: '食べる', reading: 'たべる' }],
              jlpt: ['jlpt-n5'],
              senses: [
                {
                  parts_of_speech: ['Ichidan verb'],
                  english_definitions: ['to eat'],
                },
              ],
            },
          ],
        });
      }
      if (url.includes('ja.wiktionary.org') && url.includes('titles=食べる')) {
        return makeJsonResponse({
          query: {
            pages: {
              '1': {
                extract:
                  '== 日本語 ==\n\n=== 和語の漢字表記 ===\n食べる (たべる)\n\nたべるの漢字表記。',
              },
            },
          },
        });
      }
      if (url.includes('ja.wiktionary.org') && url.includes('titles=たべる')) {
        return makeJsonResponse({
          query: {
            pages: {
              '2': {
                extract:
                  '== 日本語 ==\n\n=== 動詞 ===\nたべる【食べる】\n\n何かを、口から嚙んで飲み込む。\n今朝は食パンを2枚食べた。',
              },
            },
          },
        });
      }
      return makeJsonResponse({}, 404);
    });

    const res = await handleDictionaryRequest(
      new Request(`https://example.com/api/dictionary?lang=ja&q=${encodeURIComponent('食べる')}`),
      mockFetch as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.phonetics).toBe('たべる · Taberu');
    expect(body.jlptOrLevel).toBe('JLPT N5');
    expect(body.partOfSpeech).toBe('Động từ');
    expect(body.definitionL2).toBe('何かを、口から嚙んで飲み込む。');
    expect(body.meaningDetailVi).toBe('Nhai và nuốt thức ăn bằng miệng.');
    expect(body.example).toBe('今朝は食パンを2枚食べた。');
    expect(body.exampleVi).toBe('Sáng nay tôi đã ăn 2 lát bánh mì.');
  });

  it('extracts Chinese and Korean definitions + IPA/romanization and returns 404 when all upstreams miss', async () => {
    const zhKoFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('translate.googleapis.com')) {
        if (url.includes('|||')) {
          return makeJsonResponse([
            [['Thức uống làm từ hạt cà phê rang.|||Bạn có muốn uống một tách cà phê không?']],
          ]);
        }
        return makeJsonResponse([
          [
            ['cà phê', '커피', null, null, 10],
            [null, null, null, 'keopi'],
          ],
        ]);
      }
      if (url.includes('ko.wiktionary.org')) {
        return makeJsonResponse({
          query: {
            pages: {
              '10': {
                extract:
                  '== 한국어 ==\n(표준어/서울) IPA(표기): [kʰʌ̹pʰi]\n=== 명사 ===\n커피나무의 열매를 볶아 갈은 가루로 우려낸 음료수.\n커피 한 잔 하시겠습니까?',
              },
            },
          },
        });
      }
      return makeJsonResponse({}, 500);
    });

    const koRes = await handleDictionaryRequest(
      new Request(`https://example.com/api/dictionary?lang=ko&q=${encodeURIComponent('커피')}`),
      zhKoFetch as unknown as typeof fetch,
    );
    expect(koRes.status).toBe(200);
    const koBody = (await koRes.json()) as Record<string, unknown>;
    expect(koBody.phonetics).toBe('keopi · [kʰʌ̹pʰi]');
    expect(koBody.partOfSpeech).toBe('Danh từ');
    expect(koBody.definitionL2).toContain('커피나무의 열매를');
    expect(koBody.example).toBe('커피 한 잔 하시겠습니까?');

    const missFetch = vi.fn(async () => makeJsonResponse({}, 500));
    const missRes = await handleDictionaryRequest(
      new Request('https://example.com/api/dictionary?lang=zh&q=nonexistent'),
      missFetch as unknown as typeof fetch,
    );
    expect(missRes.status).toBe(404);
  });

  it('fails over cleanly on Cloudflare Workers when gtrans returns 429 (EN via freedictionaryapi VI + MyMemory)', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('translate.googleapis.com') || url.includes('clients5.google.com')) {
        return makeJsonResponse({ error: 'rate limited' }, 429);
      }
      if (url.includes('api.dictionaryapi.dev')) {
        return makeJsonResponse([
          {
            word: 'reschedule',
            phonetic: '/ɹiːˈʃɛdjuːl/',
            meanings: [
              {
                partOfSpeech: 'verb',
                definitions: [
                  {
                    definition: 'To schedule again or at a different time.',
                    example: "We'll have to reschedule the meeting.",
                  },
                ],
              },
            ],
          },
        ]);
      }
      if (url.includes('freedictionaryapi.com')) {
        expect(url).toContain('translations=true');
        return makeJsonResponse({
          word: 'reschedule',
          entries: [
            {
              partOfSpeech: 'verb',
              senses: [
                {
                  definition: 'To schedule again or at a different time.',
                  translations: [{ language: { code: 'vi' }, word: 'lên lịch lại' }],
                },
              ],
            },
          ],
        });
      }
      if (url.includes('api.mymemory.translated.net')) {
        const decoded = decodeURIComponent(url);
        if (decoded.includes('To schedule again')) {
          return makeJsonResponse({
            responseStatus: 200,
            responseData: { translatedText: 'Lên lịch lại vào một thời điểm khác.', match: 0.9 },
          });
        }
        return makeJsonResponse({
          responseStatus: 200,
          responseData: { translatedText: 'Chúng ta sẽ phải dời lịch cuộc họp.', match: 0.9 },
        });
      }
      return makeJsonResponse({}, 404);
    });

    const res = await handleDictionaryRequest(
      new Request('https://example.com/api/dictionary?lang=en&q=reschedule'),
      mockFetch as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Dict-Sources')).toContain('gtrans:429');
    expect(res.headers.get('Cache-Control')).toContain('max-age=604800');

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.meaningVi).toBe('lên lịch lại');
    expect(body.definitionL2).toBe('To schedule again or at a different time.');
    expect(body.meaningDetailVi).toBe('Lên lịch lại vào một thời điểm khác.');
    expect(body.exampleVi).toBe('Chúng ta sẽ phải dời lịch cuộc họp.');
  });

  it('fails over Japanese lookup to Mazii native JA-VI + Jisho + Wiktionary when gtrans returns 429', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('translate.googleapis.com')) {
        return makeJsonResponse({}, 429);
      }
      if (url.includes('mazii.net/api/search')) {
        expect(init?.method).toBe('POST');
        return makeJsonResponse({
          status: 200,
          found: true,
          data: [
            {
              word: '食べる',
              phonetic: 'たべる',
              short_mean: 'ăn; dùng bữa',
              level: ['N5'],
              means: [
                {
                  kind: 'v1',
                  mean: 'ăn (thức ăn)',
                  examples: [{ content: '朝ご飯を食べる。', mean: 'Ăn bữa sáng.' }],
                },
              ],
              synsets: [{ pos: 'verb', entry: [{ synonym: ['食う', '頂く'] }] }],
            },
          ],
        });
      }
      if (url.includes('jisho.org')) {
        return makeJsonResponse({
          data: [
            {
              japanese: [{ word: '食べる', reading: 'たべる' }],
              jlpt: ['jlpt-n5'],
              senses: [{ parts_of_speech: ['Ichidan verb'], english_definitions: ['to eat'] }],
            },
          ],
        });
      }
      if (url.includes('ja.wiktionary.org')) {
        expect(url).toContain('exchars=1200');
        return makeJsonResponse({
          query: {
            pages: {
              '1': {
                extract: '== 日本語 ==\n=== 動詞 ===\n何かを、口から嚙んで飲み込む。',
              },
            },
          },
        });
      }
      if (url.includes('clients5.google.com')) {
        return makeJsonResponse(['Nhai thứ gì đó qua miệng rồi nuốt.']);
      }
      return makeJsonResponse({}, 404);
    });

    const res = await handleDictionaryRequest(
      new Request(`https://example.com/api/dictionary?lang=ja&q=${encodeURIComponent('食べる')}`),
      mockFetch as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.meaningVi).toBe('ăn; dùng bữa');
    expect(body.jlptOrLevel).toBe('JLPT N5');
    expect(body.definitionL2).toBe('何かを、口から嚙んで飲み込む。');
    expect(body.meaningDetailVi).toBe('Nhai thứ gì đó qua miệng rồi nuốt.');
    expect(body.example).toBe('朝ご飯を食べる。');
    expect(body.exampleVi).toBe('Ăn bữa sáng.');
    expect(body.synonyms).toEqual(['食う', '頂く']);
  });

  it('fixes Wiktionary ZH parenthetical defs, KO 어원 skip, and Simplified zh-see redirects', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('translate.googleapis.com')) {
        return makeJsonResponse({}, 429);
      }
      if (url.includes('clients5.google.com')) {
        if (url.includes('sl=zh-CN') && url.includes('会议')) {
          return makeJsonResponse(['Cuộc họp']);
        }
        if (url.includes('sl=zh-CN') && url.includes('咖啡')) {
          return makeJsonResponse(['Cà phê']);
        }
        if (url.includes('sl=ko')) {
          return makeJsonResponse(['Cà phê']);
        }
        return makeJsonResponse(['Giải nghĩa chi tiết']);
      }
      if (url.includes('zh.wiktionary.org') && url.includes('titles=咖啡')) {
        return makeJsonResponse({
          query: {
            pages: {
              '10': {
                extract:
                  '== 漢語 ==\n=== 名詞 ===\n咖啡\n用炒熟的咖啡豆粉末製成的飲料(量詞：杯)\n我要喝杯咖啡提提神。 [現代標準漢語]',
              },
            },
          },
        });
      }
      if (url.includes('ko.wiktionary.org') && url.includes('titles=커피')) {
        return makeJsonResponse({
          query: {
            pages: {
              '11': {
                extract:
                  '== 한국어 ==\n=== 명사 ===\n어원: < 영어 coffee < 이탈리아어 caffè\n커피나무의 열매를 볶아 갈은 가루로 우려낸 음료수.\n커피 한 잔 하시겠습니까?',
              },
            },
          },
        });
      }
      if (url.includes('zh.wiktionary.org') && url.includes('titles=会议')) {
        if (url.includes('prop=revisions')) {
          return makeJsonResponse({
            query: {
              pages: [{ revisions: [{ slots: { main: { content: '{{zh-see|會議}}' } } }] }],
            },
          });
        }
        return makeJsonResponse({ query: { pages: { '12': { extract: '' } } } });
      }
      if (url.includes('zh.wiktionary.org') && url.includes('titles=會議')) {
        return makeJsonResponse({
          query: {
            pages: {
              '13': {
                extract: '== 漢語 ==\n=== 名詞 ===\n有組織、有目的的集體商討。',
              },
            },
          },
        });
      }
      return makeJsonResponse({}, 404);
    });

    const zhCoffee = await handleDictionaryRequest(
      new Request(`https://example.com/api/dictionary?lang=zh&q=${encodeURIComponent('咖啡')}`),
      mockFetch as unknown as typeof fetch,
    );
    expect(zhCoffee.status).toBe(200);
    expect(((await zhCoffee.json()) as { definitionL2?: string }).definitionL2).toBe(
      '用炒熟的咖啡豆粉末製成的飲料(量詞：杯)',
    );

    const koCoffee = await handleDictionaryRequest(
      new Request(`https://example.com/api/dictionary?lang=ko&q=${encodeURIComponent('커피')}`),
      mockFetch as unknown as typeof fetch,
    );
    expect(koCoffee.status).toBe(200);
    expect(((await koCoffee.json()) as { definitionL2?: string }).definitionL2).toBe(
      '커피나무의 열매를 볶아 갈은 가루로 우려낸 음료수.',
    );

    const zhSimplified = await handleDictionaryRequest(
      new Request(`https://example.com/api/dictionary?lang=zh&q=${encodeURIComponent('会议')}`),
      mockFetch as unknown as typeof fetch,
    );
    expect(zhSimplified.status).toBe(200);
    expect(((await zhSimplified.json()) as { definitionL2?: string }).definitionL2).toBe(
      '有組織、有目的的集體商討。',
    );
  });

  it('degrades gracefully to L2 definition with short max-age=300 when all VI translators fail', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('api.dictionaryapi.dev')) {
        return makeJsonResponse([
          {
            word: 'ephemeral',
            phonetic: '/ɪˈfɛmərəl/',
            meanings: [
              {
                partOfSpeech: 'adjective',
                definitions: [{ definition: 'Lasting for a very short time.' }],
              },
            ],
          },
        ]);
      }
      return makeJsonResponse({}, 429);
    });

    const res = await handleDictionaryRequest(
      new Request('https://example.com/api/dictionary?lang=en&q=ephemeral'),
      mockFetch as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.meaningVi).toBe('Lasting for a very short time.');
    expect(body.definitionL2).toBe('Lasting for a very short time.');
  });
});
