import { describe, it, expect, vi } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { getBase64DecodedByteLength } from '../../../src/core/audio/wavEncoder';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  GeminiRestClient,
  MAX_AUDIO_BASE64_BYTES,
  MAX_SINGLE_CLIP_RAW_WAV_BYTES,
  isFallbackEligibleModelError,
  isGemini4Model,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
  selectAndTrimEvaluatorClips,
  type TurnAudioInput,
} from '../../../src/core/gemini/RestClient';

function makePcm(sampleCount: number, seed = 1): Int16Array {
  const pcm = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    pcm[i] = ((i * 31 + seed) % 60000) - 30000;
  }
  return pcm;
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function decodeBase64ToUint8(base64: string): Uint8Array {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

describe('selectAndTrimEvaluatorClips (TC-17)', () => {
  it('returns empty array when no valid non-empty turns exist', () => {
    expect(selectAndTrimEvaluatorClips([])).toEqual({ clips: [] });
    expect(selectAndTrimEvaluatorClips([{ turnId: 't0', pcm16k: new Int16Array(0) }])).toEqual({
      clips: [],
    });
  });

  it('picks at most 5 longest clips from 10 turns (~4 min total) keeping total Base64 <= 5_500_000', () => {
    // 10 turns totaling ~240s (~4 min): durations 10s, 14s, 18s, 20s, 22s, 26s, 28s, 32s, 34s, 36s
    // Top 5 longest: 36s + 34s + 32s + 28s + 26s = 156s (~6.66 MB Base64 > 5.5 MB!),
    // so budget enforcement must drop/limit to stay <= 5_500_000 bytes.
    const durationsSec = [10, 28, 14, 36, 18, 32, 20, 34, 22, 26];
    const turns: TurnAudioInput[] = durationsSec.map((sec, idx) => ({
      turnId: `turn-${idx + 1}`,
      pcm16k: makePcm(sec * 16_000, idx + 1),
    }));

    const result = selectAndTrimEvaluatorClips(turns);
    expect(result.clips.length).toBeGreaterThanOrEqual(1);
    expect(result.clips.length).toBeLessThanOrEqual(5);

    const totalBase64Bytes = result.clips.reduce((sum, clip) => sum + clip.wavBase64.length, 0);
    expect(totalBase64Bytes).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);

    // Every clip must decode to a valid 16kHz RIFF/WAVE payload
    for (const clip of result.clips) {
      const wav = decodeBase64ToUint8(clip.wavBase64);
      expect(readAscii(wav, 0, 4)).toBe('RIFF');
      expect(readAscii(wav, 8, 4)).toBe('WAVE');
      expect(clip.wasTrimmed).toBe(false);
    }

    // Should include the longest turns (turn-4 = 36s, turn-8 = 34s, turn-6 = 32s)
    const selectedIds = result.clips.map((c) => c.turnId);
    expect(selectedIds).toContain('turn-4');
    expect(selectedIds).toContain('turn-8');
    expect(selectedIds).toContain('turn-6');
    expect(result.warningCode).toBe('LL-EVAL-501');
  });

  it('picks 5 longest clips without warning when 10 short turns fit within 5_500_000 Base64 bytes', () => {
    // 10 turns from 5s to 23s: top 5 longest = 23+21+19+17+15 = 95s (~4.05 MB Base64 <= 5.5 MB)
    const durationsSec = [5, 15, 7, 23, 9, 19, 11, 21, 13, 17];
    const turns: TurnAudioInput[] = durationsSec.map((sec, idx) => ({
      turnId: `short-${idx + 1}`,
      pcm16k: makePcm(sec * 16_000, idx + 1),
    }));

    const result = selectAndTrimEvaluatorClips(turns);
    expect(result.clips).toHaveLength(5);
    const totalBase64Bytes = result.clips.reduce((sum, clip) => sum + clip.wavBase64.length, 0);
    expect(totalBase64Bytes).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);
    expect(result.clips.map((c) => c.turnId)).toEqual([
      'short-2',
      'short-4',
      'short-6',
      'short-8',
      'short-10',
    ]);
    expect(result.warningCode).toBeUndefined();
  });

  it('stratifies selection across multi-part exams (partId) so each part gets at least 1 clip', () => {
    const turns: TurnAudioInput[] = [
      { turnId: 'p1-short', partId: 'part1', pcm16k: makePcm(4 * 16_000, 1) },
      { turnId: 'p2-long-1', partId: 'part2', pcm16k: makePcm(20 * 16_000, 2) },
      { turnId: 'p2-long-2', partId: 'part2', pcm16k: makePcm(18 * 16_000, 3) },
      { turnId: 'p2-long-3', partId: 'part2', pcm16k: makePcm(16 * 16_000, 4) },
      { turnId: 'p2-long-4', partId: 'part2', pcm16k: makePcm(14 * 16_000, 5) },
      { turnId: 'p2-long-5', partId: 'part2', pcm16k: makePcm(12 * 16_000, 6) },
      { turnId: 'p3-med', partId: 'part3', pcm16k: makePcm(6 * 16_000, 7) },
    ];

    const result = selectAndTrimEvaluatorClips(turns);
    expect(result.clips).toHaveLength(5);
    const ids = result.clips.map((c) => c.turnId);
    expect(ids).toContain('p1-short');
    expect(ids).toContain('p3-med');
  });

  it('caps oversized multi-part clips (e.g. IELTS 120s Part 2 + Part 1 + Part 3 > 5.5MB) equitably so all parts survive (BR-16)', () => {
    // 20s (~0.85MB b64) + 120s (~5.12MB b64) + 25s (~1.07MB b64) => ~7.04MB total (> 5.5MB)
    const p2Samples = 120 * 16_000;
    const p2Pcm = new Int16Array(p2Samples);
    for (let i = 0; i < p2Samples; i += 1) {
      p2Pcm[i] = i < 600_000 ? 1010 : i > 1_300_000 ? 3030 : 2020;
    }

    const turns: TurnAudioInput[] = [
      { turnId: 'ielts-p1', partId: 'part1', pcm16k: makePcm(20 * 16_000, 1) },
      { turnId: 'ielts-p2', partId: 'part2', pcm16k: p2Pcm },
      { turnId: 'ielts-p3', partId: 'part3', pcm16k: makePcm(25 * 16_000, 3) },
    ];

    const result = selectAndTrimEvaluatorClips(turns);
    expect(result.warningCode).toBe('LL-EVAL-501');
    expect(result.clips.map((c) => c.turnId)).toEqual(['ielts-p1', 'ielts-p2', 'ielts-p3']);

    const totalBase64Bytes = result.clips.reduce((sum, clip) => sum + clip.wavBase64.length, 0);
    expect(totalBase64Bytes).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);

    const p1Clip = result.clips[0];
    const p2Clip = result.clips[1];
    const p3Clip = result.clips[2];
    expect(p1Clip.wasTrimmed).toBe(false);
    expect(p3Clip.wasTrimmed).toBe(false);
    expect(p2Clip.wasTrimmed).toBe(true);

    // Verify Part 2 kept start, middle, and end windows
    const p2Wav = decodeBase64ToUint8(p2Clip.wavBase64);
    const p2SamplesCount = (p2Wav.byteLength - 44) / 2;
    const view = new DataView(p2Wav.buffer, p2Wav.byteOffset, p2Wav.byteLength);
    expect(view.getInt16(44, true)).toBe(1010);
    expect(view.getInt16(44 + Math.floor(p2SamplesCount / 2) * 2, true)).toBe(2020);
    expect(view.getInt16(p2Wav.byteLength - 2, true)).toBe(3030);

    // Also verify when all 3 parts individually exceed 1/3 budget (80s, 120s, 90s)
    const heavyMultiPart = selectAndTrimEvaluatorClips([
      { turnId: 'h-p1', partId: 'part1', pcm16k: makePcm(80 * 16_000, 1) },
      { turnId: 'h-p2', partId: 'part2', pcm16k: makePcm(120 * 16_000, 2) },
      { turnId: 'h-p3', partId: 'part3', pcm16k: makePcm(90 * 16_000, 3) },
    ]);
    expect(heavyMultiPart.warningCode).toBe('LL-EVAL-501');
    expect(heavyMultiPart.clips.map((c) => c.turnId)).toEqual(['h-p1', 'h-p2', 'h-p3']);
    expect(
      heavyMultiPart.clips.reduce((sum, clip) => sum + clip.wavBase64.length, 0),
    ).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);
  });

  it('stratifies selection across 4-3-2 rounds via roundIndex within 5.5MB budget', () => {
    const drillResult = selectAndTrimEvaluatorClips([
      { turnId: 'r1-main', roundIndex: 1, pcm16k: makePcm(120 * 16_000, 1) },
      { turnId: 'r2-main', roundIndex: 2, pcm16k: makePcm(90 * 16_000, 2) },
      { turnId: 'r3-main', roundIndex: 3, pcm16k: makePcm(60 * 16_000, 3) },
    ]);

    expect(drillResult.warningCode).toBe('LL-EVAL-501');
    expect(drillResult.clips.map((c) => c.turnId)).toEqual(['r1-main', 'r2-main', 'r3-main']);
    const totalB64 = drillResult.clips.reduce((sum, clip) => sum + clip.wavBase64.length, 0);
    expect(totalB64).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);
  });

  it('splits a single huge 140s clip into 3 start/mid/end windows totaling 4_124_956 PCM bytes + 44-byte RIFF header and emits LL-EVAL-501', () => {
    // 140s at 16kHz = 2,240,000 samples = 4,480,000 PCM bytes (> 4,124,956 PCM bytes)
    const totalSamples = 140 * 16_000;
    const hugePcm = new Int16Array(totalSamples);
    for (let i = 0; i < totalSamples; i += 1) {
      // Encode recognizable markers across start, mid, end regions
      hugePcm[i] = i < 700_000 ? 1111 : i > 1_500_000 ? 3333 : 2222;
    }

    const result = selectAndTrimEvaluatorClips([{ turnId: 'huge-turn', pcm16k: hugePcm }]);

    expect(result.warningCode).toBe('LL-EVAL-501');
    expect(result.clips).toHaveLength(1);
    const clip = result.clips[0];
    expect(clip.turnId).toBe('huge-turn');
    expect(clip.wasTrimmed).toBe(true);
    expect(clip.wavBase64.length).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);

    const decodedRawBytes = getBase64DecodedByteLength(clip.wavBase64);
    expect(decodedRawBytes).toBe(MAX_SINGLE_CLIP_RAW_WAV_BYTES); // 4_125_000 = 4_124_956 PCM + 44 header

    const wav = decodeBase64ToUint8(clip.wavBase64);
    expect(wav.byteLength).toBe(4_125_000);
    expect(readAscii(wav, 0, 4)).toBe('RIFF');
    expect(readAscii(wav, 8, 4)).toBe('WAVE');

    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(view.getUint32(40, true)).toBe(4_124_956); // data chunk size
    // Verify start, middle, and end windows were all sampled
    expect(view.getInt16(44, true)).toBe(1111);
    expect(view.getInt16(44 + 687_493 * 2 + 100, true)).toBe(2222);
    expect(view.getInt16(wav.byteLength - 2, true)).toBe(3333);
  });
});

describe('GeminiRestClient', () => {
  it('TC-01: discoverModels sends x-goog-api-key header, NEVER embeds ?key= in URL, paginates, and filters models', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-3.8-live',
                supportedGenerationMethods: ['bidiGenerateContent'],
              },
              {
                name: 'models/gemini-2.5-pro',
                supportedGenerationMethods: ['generateContent', 'countTokens'],
              },
              {
                name: 'models/text-embedding-004',
                supportedGenerationMethods: ['embedContent'],
              },
            ],
            nextPageToken: 'page-2-token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-2.5-flash',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const client = new GeminiRestClient(fetchMock, { retryDelayMs: 0 });
    const result = await client.discoverModels('AIzaSecretKey123');

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [firstUrl, firstInit] = fetchMock.mock.calls[0];
    expect(String(firstUrl)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
    );
    expect(String(firstUrl)).not.toContain('key=');
    expect(String(firstUrl)).not.toContain('AIzaSecretKey123');
    expect(new Headers(firstInit?.headers).get('x-goog-api-key')).toBe('AIzaSecretKey123');

    const [secondUrl, secondInit] = fetchMock.mock.calls[1];
    expect(String(secondUrl)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&pageToken=page-2-token',
    );
    expect(String(secondUrl)).not.toContain('key=');
    expect(new Headers(secondInit?.headers).get('x-goog-api-key')).toBe('AIzaSecretKey123');

    expect(result.liveModels).toEqual(['gemini-3.8-live']);
    expect(result.translateModels).toEqual([]);
    expect(result.evalModels).toContain('gemini-2.5-flash');
    expect(result.evalModels).toContain('gemini-2.5-pro');
    expect(result.evalModels).not.toContain('text-embedding-004');
    expect(result.recommendedLiveModel).toBe('gemini-3.8-live');
    expect(result.recommendedEvalModel).toBe('gemini-2.5-flash');
  });

  it('prefers gemini-4-live / gemini-3.8-live and proven Flash evaluators over preview/latest/TTS/image models', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.5-transcribe-live',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-3.1-flash-live-preview',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
            { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
            {
              name: 'models/gemini-3.5-live-translate-preview',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-live-translate',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-2.5-flash-preview-tts',
              supportedGenerationMethods: ['generateContent'],
            },
            { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3-pro-image', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200 },
      ),
    );

    const client = new GeminiRestClient(fetchMock, { retryDelayMs: 0 });
    const result = await client.discoverModels('AQ.TEST_MOCK_KEY_1234567890');

    expect(result.recommendedLiveModel).toBe('gemini-4-live');
    expect(result.recommendedEvalModel).toBe('gemini-3.6-flash');
    expect(result.translateModels).toEqual([
      'gemini-4-live-translate',
      'gemini-3.5-live-translate-preview',
    ]);
    expect(result.liveModels).not.toContain('gemini-4-live-translate');
    expect(result.liveModels).not.toContain('gemini-3.5-transcribe-live');
    expect(result.evalModels).not.toContain('gemini-2.5-flash-preview-tts');
    expect(result.evalModels).not.toContain('gemini-3-pro-image');
  });

  it('supports customLiveModelId override in discoverModels', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.8-live',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const client = new GeminiRestClient(fetchMock, { retryDelayMs: 0 });
    const result = await client.discoverModels('AIzaSecretKey123', {
      customLiveModelId: 'gemini-4-live',
    });

    expect(result.recommendedLiveModel).toBe('gemini-4-live');
    expect(result.liveModels).toContain('gemini-4-live');
    expect(result.liveModels).toContain('gemini-3.8-live');
  });

  it('maps 401/403 in discoverModels and evaluateJson to LL-AUTH-102', async () => {
    for (const status of [401, 403]) {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation(() => Promise.resolve(new Response('Unauthorized', { status })));
      const client = new GeminiRestClient(fetchMock, { retryDelayMs: 0 });

      await expect(client.discoverModels('bad-key')).rejects.toSatisfy(
        (err: unknown) => err instanceof LingoAppError && err.code === 'LL-AUTH-102',
      );

      await expect(
        client.evaluateJson({
          apiKey: 'bad-key',
          modelId: 'gemini-2.5-flash',
          promptText: 'Evaluate',
          responseSchema: { type: 'OBJECT' },
        }),
      ).rejects.toSatisfy(
        (err: unknown) => err instanceof LingoAppError && err.code === 'LL-AUTH-102',
      );
    }
  });

  it('maps 429 to LL-NET-205 in discoverModels and LL-EVAL-503 in evaluateJson', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(() => Promise.resolve(new Response('Rate limited', { status: 429 })));
    const client = new GeminiRestClient(fetchMock, { retryDelayMs: 0 });

    await expect(client.discoverModels('key')).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-NET-205',
    );

    await expect(
      client.evaluateJson({
        apiKey: 'key',
        modelId: 'gemini-2.5-flash',
        promptText: 'Evaluate',
        responseSchema: { type: 'OBJECT' },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-EVAL-503',
    );
  });

  it('retries 503 ONCE in evaluateJson and succeeds on 2nd attempt, or throws LL-EVAL-506 if retry also returns 503', async () => {
    const succeedOnRetryFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Busy', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"overallBand":"7.0"}' }] } }],
          }),
          { status: 200 },
        ),
      );

    const client1 = new GeminiRestClient(succeedOnRetryFetch, { retryDelayMs: 0 });
    const parsed = await client1.evaluateJson<{ overallBand: string }>({
      apiKey: 'key',
      modelId: 'gemini-2.5-flash',
      promptText: 'Score',
      responseSchema: { type: 'OBJECT' },
    });
    expect(parsed).toEqual({ overallBand: '7.0' });
    expect(succeedOnRetryFetch).toHaveBeenCalledTimes(2);

    const always503Fetch = vi
      .fn<typeof fetch>()
      .mockImplementation(() => Promise.resolve(new Response('Overloaded', { status: 503 })));
    const client2 = new GeminiRestClient(always503Fetch, { retryDelayMs: 0 });

    await expect(
      client2.evaluateJson({
        apiKey: 'key',
        modelId: 'gemini-2.5-flash',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-EVAL-506',
    );
    expect(always503Fetch).toHaveBeenCalledTimes(2);
  });

  it('maps AbortError/timeout and network offline to LL-EVAL-506 in evaluateJson, and LL-NET-206/LL-NET-201 in discoverModels', async () => {
    // Timeout via AbortController
    const hangingFetch = vi.fn<typeof fetch>((_input, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });

    const timeoutClient = new GeminiRestClient(hangingFetch, { retryDelayMs: 0 });
    await expect(
      timeoutClient.evaluateJson({
        apiKey: 'key',
        modelId: 'gemini-2.5-flash',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
        timeoutMs: 10,
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-EVAL-506',
    );
    expect(hangingFetch).toHaveBeenCalledTimes(2);

    // Timeout on 1st attempt retries once and succeeds if 2nd attempt succeeds
    const timeoutThenOkFetch = vi
      .fn<typeof fetch>()
      .mockImplementationOnce((_input, init) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      })
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"overallBand":"7.5"}' }] } }],
          }),
          { status: 200 },
        ),
      );
    const timeoutRetryClient = new GeminiRestClient(timeoutThenOkFetch, { retryDelayMs: 0 });
    await expect(
      timeoutRetryClient.evaluateJson<{ overallBand: string }>({
        apiKey: 'key',
        modelId: 'gemini-2.5-flash',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
        timeoutMs: 10,
      }),
    ).resolves.toEqual({ overallBand: '7.5' });
    expect(timeoutThenOkFetch).toHaveBeenCalledTimes(2);

    // Network offline rejection
    const offlineFetch = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    const offlineClient = new GeminiRestClient(offlineFetch, { retryDelayMs: 0 });

    await expect(
      offlineClient.evaluateJson({
        apiKey: 'key',
        modelId: 'gemini-2.5-flash',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-EVAL-506',
    );

    await expect(offlineClient.discoverModels('key')).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-NET-201',
    );

    const server503Fetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Busy', { status: 503 }));
    const server503Client = new GeminiRestClient(server503Fetch, { retryDelayMs: 0 });
    await expect(server503Client.discoverModels('key')).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-NET-206',
    );
  });

  it('maps 400 with clips to LL-EVAL-504, 404 to LL-NET-207, and handles fenced JSON and empty candidates', async () => {
    const fetch400 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Unsupported audio', { status: 400 }));
    const client400 = new GeminiRestClient(fetch400, { retryDelayMs: 0 });
    await expect(
      client400.evaluateJson({
        apiKey: 'key',
        modelId: 'gemini-2.5-pro',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
        clips: [{ turnId: 't1', wavBase64: 'UklGRg==', wasTrimmed: false }],
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-EVAL-504',
    );

    const fetch404 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Not found', { status: 404 }));
    const client404 = new GeminiRestClient(fetch404, { retryDelayMs: 0 });
    await expect(
      client404.evaluateJson({
        apiKey: 'key',
        modelId: 'nonexistent-model',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-NET-207',
    );

    const fetchFenced = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '```json\n{"score":95}\n```' }] } }],
        }),
        { status: 200 },
      ),
    );
    const clientFenced = new GeminiRestClient(fetchFenced, { retryDelayMs: 0 });
    await expect(
      clientFenced.evaluateJson<{ score: number }>({
        apiKey: 'key',
        modelId: 'gemini-2.5-flash',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
      }),
    ).resolves.toEqual({ score: 95 });

    const fetchEmptyCandidates = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [] }), { status: 200 }));
    const clientEmpty = new GeminiRestClient(fetchEmptyCandidates, { retryDelayMs: 0 });
    await expect(
      clientEmpty.evaluateJson({
        apiKey: 'key',
        modelId: 'gemini-2.5-flash',
        promptText: 'Score',
        responseSchema: { type: 'OBJECT' },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-EVAL-502',
    );
  });

  it('maps malformed JSON response in evaluateJson to LL-EVAL-502 and sends x-goog-api-key + inline audio clips', async () => {
    const malformedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{not-valid-json' }] } }],
        }),
        { status: 200 },
      ),
    );
    const client1 = new GeminiRestClient(malformedFetch, { retryDelayMs: 0 });

    await expect(
      client1.evaluateJson({
        apiKey: 'key-abc',
        modelId: 'models/gemini-2.5-flash',
        promptText: 'Evaluate user',
        responseSchema: { type: 'OBJECT' },
        clips: [{ turnId: 't1', wavBase64: 'UklGRg==', wasTrimmed: false }],
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-EVAL-502',
    );

    const [url, init] = malformedFetch.mock.calls[0];
    expect(String(url)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(String(url)).not.toContain('key=');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('key-abc');

    const sentBody = JSON.parse(String(init?.body));
    expect(sentBody.generationConfig.responseMimeType).toBe('application/json');
    expect(sentBody.contents[0].parts).toEqual([
      { text: 'Evaluate user' },
      { inlineData: { mimeType: 'audio/wav', data: 'UklGRg==' } },
    ]);
  });

  it('prefers Gemini 4 primary models, demotes deprecated gemini-4-argon, and excludes genie/embedding/decision models', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.6-flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-4-argon',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-4-neon',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-4-hydrogen',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/genie-4',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-embedding-001',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-3.8-live',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-live',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-3.5-live-translate-preview',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-live-translate',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const client = new GeminiRestClient(fetchMock, { retryDelayMs: 0 });
    const result = await client.discoverModels('AIzaSecretKey123');

    expect(isGemini4Model('gemini-4-hydrogen')).toBe(true);
    expect(isGemini4Model('gemini-3.6-flash')).toBe(false);
    expect(result.recommendedLiveModel).toBe('gemini-4-live');
    expect(result.recommendedTranslateModel).toBe('gemini-4-live-translate');
    expect(result.recommendedEvalModel).toBe('gemini-4-hydrogen');
    expect(result.evalModels.indexOf('gemini-4-hydrogen')).toBeLessThan(
      result.evalModels.indexOf('gemini-3.6-flash'),
    );
    expect(result.evalModels.indexOf('gemini-3.6-flash')).toBeLessThan(
      result.evalModels.indexOf('gemini-4-argon'),
    );
    expect(result.evalModels).not.toContain('genie-4');
    expect(result.evalModels).not.toContain('gemini-embedding-001');
    expect(result.translateModels).toEqual([
      'gemini-4-live-translate',
      'gemini-3.5-live-translate-preview',
    ]);
  });

  it('resolveModelFallbackCandidates & runWithEvalModelFallback fall back on 404/429/503 but rethrow auth errors immediately', async () => {
    const candidates = resolveModelFallbackCandidates(
      'gemini-4-argon',
      ['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-2.5-flash'],
      3,
      DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
    );
    expect(candidates).toEqual(['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.6-flash']);

    expect(
      resolveModelFallbackCandidates(undefined, [], 3, DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL),
    ).toEqual(['gemini-4-hydrogen']);

    const attemptedModels: string[] = [];
    const okRun = await runWithEvalModelFallback(candidates, async (modelId) => {
      attemptedModels.push(modelId);
      if (modelId === 'gemini-4-argon') {
        throw new LingoAppError('LL-NET-207', { httpStatus: 404 });
      }
      if (modelId === 'gemini-4-hydrogen') {
        throw new LingoAppError('LL-EVAL-503', { httpStatus: 429 });
      }
      return { score: 8.5 };
    });

    expect(okRun).toEqual({
      result: { score: 8.5 },
      modelUsed: 'gemini-3.6-flash',
      fallbackAttempted: true,
    });
    expect(attemptedModels).toEqual(['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.6-flash']);
    expect(
      isFallbackEligibleModelError(new LingoAppError('LL-EVAL-506', { httpStatus: 503 })),
    ).toBe(true);
    expect(
      isFallbackEligibleModelError(new LingoAppError('LL-AUTH-102', { httpStatus: 401 })),
    ).toBe(false);

    const authAttempted: string[] = [];
    await expect(
      runWithEvalModelFallback(['gemini-4-hydrogen', 'gemini-3.6-flash'], async (modelId) => {
        authAttempted.push(modelId);
        throw new LingoAppError('LL-AUTH-102', { httpStatus: 401 });
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-AUTH-102',
    );
    expect(authAttempted).toEqual(['gemini-4-hydrogen']);

    // I-1 regression: timeouts throw immediately without retry and are NOT fallback-eligible
    expect(
      isFallbackEligibleModelError(
        new LingoAppError('LL-EVAL-506', { safeContext: { reason: 'timeout' } }),
      ),
    ).toBe(false);
    const timeoutFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    const timeoutClient = new GeminiRestClient(timeoutFetch, { retryDelayMs: 0 });
    await expect(
      timeoutClient.evaluateJson({
        apiKey: 'AIzaSyTEST_MOCK_KEY_TIMEOUT',
        modelId: 'gemini-4-hydrogen',
        promptText: 'Quick tip',
        responseSchema: { type: 'OBJECT' },
        timeoutMs: 5_000,
        retryOnTimeout: false,
      }),
    ).rejects.toMatchObject({ code: 'LL-EVAL-506' });
    expect(timeoutFetch).toHaveBeenCalledTimes(1);

    // Thinking parts (thought: true) must be skipped so JSON parsing succeeds cleanly
    const thoughtFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'Let me think carefully first...', thought: true },
                  { text: '{"meaningVi":"xin chào"}' },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const thoughtClient = new GeminiRestClient(thoughtFetch, { retryDelayMs: 0 });
    const thoughtParsed = await thoughtClient.evaluateJson<{ meaningVi: string }>({
      apiKey: 'AIzaSyTEST_MOCK_KEY_THOUGHT',
      modelId: 'gemini-2.5-flash',
      promptText: 'Define hello',
      responseSchema: { type: 'OBJECT' },
    });
    expect(thoughtParsed.meaningVi).toBe('xin chào');

    // Optional fallbackOnTimeout lets interactive lookups try the next fast model on timeout
    const timeoutFallbackAttempted: string[] = [];
    const fallbackTimeoutRun = await runWithEvalModelFallback(
      ['gemini-4-hydrogen', 'gemini-2.5-flash'],
      async (modelId) => {
        timeoutFallbackAttempted.push(modelId);
        if (modelId === 'gemini-4-hydrogen') {
          throw new LingoAppError('LL-EVAL-506', { safeContext: { reason: 'timeout' } });
        }
        return { ok: true };
      },
      { fallbackOnTimeout: true },
    );
    expect(timeoutFallbackAttempted).toEqual(['gemini-4-hydrogen', 'gemini-2.5-flash']);
    expect(fallbackTimeoutRun.modelUsed).toBe('gemini-2.5-flash');
  });
});
