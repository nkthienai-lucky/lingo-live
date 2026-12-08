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
});
