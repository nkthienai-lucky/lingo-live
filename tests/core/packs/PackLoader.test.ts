import { describe, expect, it, vi } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { createPackLoader } from '../../../src/core/packs/PackLoader';
import type { ExamPack, PackManifest, ScenarioPack } from '../../../src/core/storage/types';

function makeValidManifest(): PackManifest {
  return {
    version: 1,
    scenarios: [
      {
        id: 'en-everyday',
        language: 'en',
        track: 'everyday',
        path: '/packs/scenarios/en-everyday.json',
        count: 1,
      },
    ],
    exams: [
      {
        id: 'toeic-speaking-01',
        examType: 'toeic_speaking',
        language: 'en',
        titleVi: 'TOEIC Speaking 01',
        path: '/packs/exams/toeic-speaking-01.json',
      },
    ],
  };
}

function makeValidScenario(): ScenarioPack {
  return {
    id: 'en-everyday-coffee',
    language: 'en',
    track: 'everyday',
    minBand: 'A2',
    maxBand: 'B2',
    titleVi: 'Gọi cà phê',
    aiPersona: 'Friendly barista',
    openingPrompt: 'What would you like today?',
    objectiveChecklist: ['Order a drink', 'Confirm size'],
    warmupPhrases: [
      {
        phrase: 'oat milk',
        phonetics: '/oʊt mɪlk/',
        meaningVi: 'sữa yến mạch',
        example: 'Can I have oat milk?',
      },
    ],
    templates: [
      {
        pattern: 'I would like a [drink].',
        hintVi: 'Gọi đồ uống',
      },
    ],
    staticHints: ['Speak clearly'],
  };
}

function makeValidExam(): ExamPack {
  return {
    id: 'toeic-speaking-01',
    examType: 'toeic_speaking',
    language: 'en',
    titleVi: 'TOEIC Speaking 01',
    questions: [
      {
        qNum: 3,
        partId: 'picture',
        prepSeconds: 45,
        speakSeconds: 30,
        hasScratchpad: true,
        imageAssetPath: '/packs/images/toeic-q3.webp',
        promptText: 'Describe the picture.',
      },
    ],
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('PackLoader', () => {
  it('loads and caches manifest.json via lazy fetch', async () => {
    const manifest = makeValidManifest();
    const fetchMock = vi.fn(async () => jsonResponse(manifest));
    const loader = createPackLoader(fetchMock as unknown as typeof fetch);

    const first = await loader.loadManifest();
    const second = await loader.loadManifest();

    expect(first).toEqual(manifest);
    expect(second).toEqual(manifest);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/packs/manifest.json');
  });

  it('deduplicates concurrent manifest requests and allows retry after failure', async () => {
    const manifest = makeValidManifest();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Network down'))
      .mockResolvedValueOnce(jsonResponse(manifest));

    const loader = createPackLoader(fetchMock);

    await expect(loader.loadManifest()).rejects.toMatchObject({
      code: 'LL-CNT-701',
    });

    const [a, b] = await Promise.all([loader.loadManifest(), loader.loadManifest()]);
    expect(a).toEqual(manifest);
    expect(b).toEqual(manifest);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('loads and caches scenario pack files by path', async () => {
    const scenarios = [makeValidScenario()];
    const fetchMock = vi.fn(async () => jsonResponse(scenarios));
    const loader = createPackLoader(fetchMock as unknown as typeof fetch);

    const first = await loader.loadScenarioPackFile('/packs/scenarios/en-everyday.json');
    const second = await loader.loadScenarioPackFile('/packs/scenarios/en-everyday.json');

    expect(first).toEqual(scenarios);
    expect(second).toEqual(scenarios);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/packs/scenarios/en-everyday.json');
  });

  it('loads and caches exam pack files by path', async () => {
    const exam = makeValidExam();
    const fetchMock = vi.fn(async () => jsonResponse(exam));
    const loader = createPackLoader(fetchMock as unknown as typeof fetch);

    const first = await loader.loadExamPack('/packs/exams/toeic-speaking-01.json');
    const second = await loader.loadExamPack('/packs/exams/toeic-speaking-01.json');

    expect(first).toEqual(exam);
    expect(second).toEqual(exam);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('loads image assets as base64 with verified image/* Content-Type and caches result', async () => {
    const bytes = new Uint8Array([0x52, 0x49, 0x46, 0x46]); // "RIFF" -> base64 "UklGRg=="
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(bytes, {
          status: 200,
          headers: { 'Content-Type': 'image/webp; charset=binary' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        }),
      );

    const loader = createPackLoader(fetchMock);

    const webp = await loader.loadImageAsBase64('/packs/images/toeic-q3.webp');
    const webpCached = await loader.loadImageAsBase64('/packs/images/toeic-q3.webp');
    expect(webp).toEqual({ mimeType: 'image/webp', dataBase64: 'UklGRg==' });
    expect(webpCached).toEqual(webp);

    const png = await loader.loadImageAsBase64('/packs/images/diagram.png');
    expect(png.mimeType).toBe('image/png');

    const jpg = await loader.loadImageAsBase64('/packs/images/photo.jpg');
    expect(jpg.mimeType).toBe('image/jpeg');

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('clears all cached entries when clearCache() is called', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('manifest.json')) {
        return jsonResponse(makeValidManifest());
      }
      if (url.endsWith('.webp')) {
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'Content-Type': 'image/webp' },
        });
      }
      return jsonResponse([makeValidScenario()]);
    });

    const loader = createPackLoader(fetchMock as unknown as typeof fetch);

    await loader.loadManifest();
    await loader.loadScenarioPackFile('/packs/scenarios/en-everyday.json');
    await loader.loadImageAsBase64('/packs/images/toeic-q3.webp');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    loader.clearCache();

    await loader.loadManifest();
    await loader.loadScenarioPackFile('/packs/scenarios/en-everyday.json');
    await loader.loadImageAsBase64('/packs/images/toeic-q3.webp');
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('does not poison cache or evict newer in-flight entry when clearCache() is called mid-fetch', async () => {
    const staleManifest: PackManifest = { ...makeValidManifest(), version: 1 };
    const freshManifest: PackManifest = { ...makeValidManifest(), version: 2 };

    let resolveStale!: (res: Response) => void;
    let resolveFresh!: (res: Response) => void;
    const stalePromise = new Promise<Response>((resolve) => {
      resolveStale = resolve;
    });
    const freshPromise = new Promise<Response>((resolve) => {
      resolveFresh = resolve;
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(stalePromise)
      .mockReturnValueOnce(freshPromise);

    const loader = createPackLoader(fetchMock);

    const firstLoad = loader.loadManifest();
    loader.clearCache();

    // Resolve stale response AFTER clearCache() — must NOT populate cache
    resolveStale(jsonResponse(staleManifest));
    await expect(firstLoad).resolves.toEqual(staleManifest);

    // Subsequent loadManifest() must fetch freshManifest instead of returning staleManifest
    const secondLoad = loader.loadManifest();
    resolveFresh(jsonResponse(freshManifest));
    await expect(secondLoad).resolves.toEqual(freshManifest);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws LL-CNT-702 on malformed Zod schemas or invalid JSON', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ version: 'bad' }))
      .mockResolvedValueOnce(jsonResponse([{ id: '' }]))
      .mockResolvedValueOnce(jsonResponse({ id: 'bad-exam', questions: [] }))
      .mockResolvedValueOnce(new Response('{invalid-json', { status: 200 }));

    const loader = createPackLoader(fetchMock);

    await expect(loader.loadManifest()).rejects.toMatchObject({ code: 'LL-CNT-702' });
    await expect(
      loader.loadScenarioPackFile('/packs/scenarios/en-everyday.json'),
    ).rejects.toMatchObject({ code: 'LL-CNT-702' });
    await expect(loader.loadExamPack('/packs/exams/toeic-speaking-01.json')).rejects.toMatchObject({
      code: 'LL-CNT-702',
    });
    await expect(loader.loadManifest()).rejects.toMatchObject({ code: 'LL-CNT-702' });
  });

  it('maps HTTP 404 and network errors to LL-CNT-701 (packs) and LL-CNT-703 (images)', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        new Response(new Uint8Array(0), { status: 200, headers: { 'Content-Type': 'image/webp' } }),
      );

    const loader = createPackLoader(fetchMock);

    try {
      await loader.loadScenarioPackFile('/packs/scenarios/missing.json');
      expect.unreachable('Expected 404 to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-CNT-701');
      expect((err as LingoAppError).httpStatus).toBe(404);
    }

    await expect(loader.loadExamPack('/packs/exams/missing.json')).rejects.toMatchObject({
      code: 'LL-CNT-701',
    });

    try {
      await loader.loadImageAsBase64('/packs/images/missing.webp');
      expect.unreachable('Expected image 404 to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-CNT-703');
      expect((err as LingoAppError).httpStatus).toBe(404);
    }

    await expect(loader.loadImageAsBase64('/packs/images/offline.webp')).rejects.toMatchObject({
      code: 'LL-CNT-703',
    });

    await expect(loader.loadImageAsBase64('/packs/images/empty.webp')).rejects.toMatchObject({
      code: 'LL-CNT-703',
    });
  });

  it('rejects invalid or unsafe paths outside /packs/ cleanly', async () => {
    const fetchMock = vi.fn();
    const loader = createPackLoader(fetchMock as unknown as typeof fetch);

    const badPaths = [
      '',
      'scenarios/en-everyday.json',
      '/etc/passwd',
      '/packs/../secrets.json',
      'https://evil.com/packs/scenarios/en-everyday.json',
      '//evil.com/packs/scenarios/en-everyday.json',
      '/packs/scenarios/en-everyday.json?foo=bar',
      '/packs/scenarios\\win.json',
      '/packs/',
    ];

    for (const badPath of badPaths) {
      await expect(loader.loadScenarioPackFile(badPath)).rejects.toMatchObject({
        code: 'LL-CNT-702',
      });
      await expect(loader.loadExamPack(badPath)).rejects.toMatchObject({
        code: 'LL-CNT-702',
      });
      await expect(loader.loadImageAsBase64(badPath)).rejects.toMatchObject({
        code: 'LL-CNT-702',
      });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws LL-CNT-701 when loadImageAsBase64 receives HTML or non-image Content-Type', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream' },
        }),
      )
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));

    const loader = createPackLoader(fetchMock);

    await expect(loader.loadImageAsBase64('/packs/images/spa-fallback.webp')).rejects.toMatchObject(
      {
        code: 'LL-CNT-701',
      },
    );
    await expect(loader.loadImageAsBase64('/packs/images/octet.webp')).rejects.toMatchObject({
      code: 'LL-CNT-701',
    });
    await expect(loader.loadImageAsBase64('/packs/images/no-ct.webp')).rejects.toMatchObject({
      code: 'LL-CNT-701',
    });
  });

  it('loads, validates, and caches catalog packs via loadCatalogPack()', async () => {
    const catalog = [
      {
        id: 'en-a1-001',
        num: 1,
        language: 'en',
        level: 'A1',
        domain: 'daily_life',
        titleVi: 'Chào hỏi hàng xóm mới',
        setting: 'Apartment hallway in the morning',
        userRole: 'Người thuê nhà mới',
        aiRole: 'Friendly neighbor',
        goalVi: 'Tự giới thiệu tên và hỏi giờ đổ rác',
        twists: ['Hàng xóm đang vội đi làm', 'Hàng xóm hỏi quê bạn', 'Thang máy đang bảo trì'],
        starterSentences: [
          'Hi, I just moved in next door.',
          'Nice to meet you!',
          'Where do we put the trash?',
        ],
      },
    ];
    const fetchMock = vi.fn(async () => jsonResponse(catalog));
    const loader = createPackLoader(fetchMock as unknown as typeof fetch);

    const first = await loader.loadCatalogPack!('/packs/catalog/en-catalog.json');
    const second = await loader.loadCatalogPack!('/packs/catalog/en-catalog.json');
    expect(first).toEqual(catalog);
    expect(second).toEqual(catalog);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    loader.clearCache();
    await loader.loadCatalogPack!('/packs/catalog/en-catalog.json');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
