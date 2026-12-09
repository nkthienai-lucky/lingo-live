import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LiveWsClient,
  type LiveClientEvent,
  type LiveSetupOptions,
  type LiveWsLike,
  type WebSocketFactory,
} from '../../../src/core/gemini/LiveWsClient';

class MockWebSocket implements LiveWsLike {
  binaryType = 'blob';
  readyState = 0; // CONNECTING
  sent: string[] = [];
  closeCalls: Array<{ code?: number; reason?: string }> = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string | ArrayBuffer | Blob }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(public readonly url: string) {}

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    this.closeCalls.push({ code, reason });
    this.readyState = 3; // CLOSED
    this.onclose?.({ code: code ?? 1000, reason });
  }

  simulateOpen(): void {
    this.readyState = 1; // OPEN
    this.onopen?.({});
  }

  simulateMessage(data: string | ArrayBuffer | Blob): void {
    this.onmessage?.({ data });
  }

  simulateServerClose(code: number, reason?: string): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

function createBaseOpts(overrides: Partial<LiveSetupOptions> = {}): LiveSetupOptions {
  return {
    apiKey: 'AIzaSyTestSecretKey12345',
    modelId: 'gemini-2.5-flash-native-audio-preview-09-2025',
    systemInstruction: 'You are a helpful speaking partner.',
    ...overrides,
  };
}

function setupConnectedClient(opts: Partial<LiveSetupOptions> = {}): {
  client: LiveWsClient;
  ws: MockWebSocket;
  events: LiveClientEvent[];
  lastUrl: () => string;
} {
  let latestWs: MockWebSocket | null = null;
  let capturedUrl = '';
  const factory: WebSocketFactory = (url) => {
    capturedUrl = url;
    latestWs = new MockWebSocket(url);
    return latestWs;
  };
  const client = new LiveWsClient(factory);
  const events: LiveClientEvent[] = [];
  client.onEvent((ev) => events.push(ev));
  client.connect(createBaseOpts(opts));
  if (!latestWs) {
    throw new Error('MockWebSocket was not constructed');
  }
  return {
    client,
    ws: latestWs,
    events,
    lastUrl: () => capturedUrl,
  };
}

describe('LiveWsClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('connects to BidiGenerateContent with ?key= by default and BidiGenerateContentConstrained with ?access_token= for ephemeralToken', () => {
    const byok = setupConnectedClient({ apiKey: 'AIzaTest+Key/1' });
    expect(byok.lastUrl()).toBe(
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=AIzaTest%2BKey%2F1',
    );

    const eph = setupConnectedClient({
      apiKey: 'unused-key',
      ephemeralToken: 'eph-token/123',
    });
    expect(eph.lastUrl()).toBe(
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=eph-token%2F123',
    );
  });

  it('TC-05: sends compliant setup on open, omits proactivity, gates outbound methods until setupComplete, and times out with LL-LIVE-401 after 10,000ms', () => {
    const { client, ws, events } = setupConnectedClient({
      voiceName: 'Aoede',
      inputLanguageCodes: ['en-US'],
      vadSilenceMs: 1200,
    });

    expect(ws.binaryType).toBe('arraybuffer');
    expect(client.isSetupComplete()).toBe(false);

    // Blocked before open / setupComplete
    expect(client.sendPcm16k('AAAA')).toBe(false);
    expect(client.sendAudioStreamEnd()).toBe(false);
    expect(client.sendActivityStart()).toBe(false);
    expect(client.sendActivityEnd()).toBe(false);
    expect(client.sendClientContent([{ role: 'user', parts: [{ text: 'hi' }] }])).toBe(false);

    ws.simulateOpen();
    expect(ws.sent).toHaveLength(1);
    const setupMsg = JSON.parse(ws.sent[0]) as { setup: Record<string, unknown> };
    expect(setupMsg.setup).toMatchObject({
      model: 'models/gemini-2.5-flash-native-audio-preview-09-2025',
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Aoede' },
          },
        },
      },
      systemInstruction: {
        parts: [{ text: 'You are a helpful speaking partner.' }],
      },
      inputAudioTranscription: {
        languageCodes: ['en-US'],
      },
      outputAudioTranscription: {},
      realtimeInputConfig: {
        automaticActivityDetection: {
          disabled: false,
          silenceDurationMs: 1200,
        },
      },
      contextWindowCompression: { slidingWindow: {} },
      sessionResumption: {},
    });
    expect(setupMsg.setup).not.toHaveProperty('proactivity');

    // Still gated after open until setupComplete arrives
    expect(client.sendPcm16k('AAAA')).toBe(false);
    expect(ws.sent).toHaveLength(1);

    // Timeout at 10,000ms if setupComplete does not arrive
    vi.advanceTimersByTime(9_999);
    expect(events).toEqual([]);
    vi.advanceTimersByTime(1);

    const errEvents = events.filter((e) => e.type === 'error');
    expect(errEvents).toHaveLength(1);
    if (errEvents[0].type === 'error') {
      expect(errEvents[0].error.code).toBe('LL-LIVE-401');
      expect(JSON.stringify(errEvents[0].error)).not.toContain('AIzaSyTestSecretKey12345');
    }
    expect(ws.closeCalls).toHaveLength(1);
  });

  it('TC-05b: omits languageCodes when inputLanguageCodes is omitted, uses resumptionHandle when provided, and unlocks outbound sends on setupComplete', () => {
    const { client, ws, events } = setupConnectedClient({
      modelId: 'models/custom-live-model',
      resumptionHandle: 'resume-handle-0',
      disableAutoVad: true,
    });

    expect(client.getResumptionHandle()).toBe('resume-handle-0');
    ws.simulateOpen();

    const setupMsg = JSON.parse(ws.sent[0]) as { setup: Record<string, unknown> };
    expect(setupMsg.setup.model).toBe('models/custom-live-model');
    expect(setupMsg.setup.inputAudioTranscription).toEqual({});
    expect(setupMsg.setup.sessionResumption).toEqual({ handle: 'resume-handle-0' });
    expect(setupMsg.setup.realtimeInputConfig).toEqual({
      automaticActivityDetection: { disabled: true },
    });
    expect(setupMsg.setup).not.toHaveProperty('proactivity');

    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));
    expect(client.isSetupComplete()).toBe(true);
    expect(events).toContainEqual({ type: 'setup_complete' });

    // Advancing past 10_000ms must NOT emit LL-LIVE-401 after setupComplete
    vi.advanceTimersByTime(15_000);
    expect(events.some((e) => e.type === 'error')).toBe(false);

    expect(client.sendPcm16k('PCM_B64')).toBe(true);
    expect(client.sendAudioStreamEnd()).toBe(true);
    expect(client.sendActivityStart()).toBe(true);
    expect(client.sendActivityEnd()).toBe(true);

    expect(JSON.parse(ws.sent[1])).toEqual({
      realtimeInput: {
        audio: { mimeType: 'audio/pcm;rate=16000', data: 'PCM_B64' },
      },
    });
    expect(JSON.parse(ws.sent[2])).toEqual({
      realtimeInput: { audioStreamEnd: true },
    });
    expect(JSON.parse(ws.sent[3])).toEqual({
      realtimeInput: { activityStart: {} },
    });
    expect(JSON.parse(ws.sent[4])).toEqual({
      realtimeInput: { activityEnd: {} },
    });
  });

  it('Review Focus #1: decodes ArrayBuffer and Blob frames in strict serialized arrival order without losing events', async () => {
    vi.useRealTimers();
    const { ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));

    const encoder = new TextEncoder();

    // Frame 1: ArrayBuffer with UTF-8 multi-byte text
    const frame1Bytes = encoder.encode(
      JSON.stringify({
        serverContent: {
          inputTranscription: { text: 'Xin chào 世界' },
        },
      }),
    );
    const frame1Buffer = frame1Bytes.buffer.slice(
      frame1Bytes.byteOffset,
      frame1Bytes.byteOffset + frame1Bytes.byteLength,
    );
    ws.simulateMessage(frame1Buffer);

    // Frame 2: Slow Blob (resolves AFTER Frame 3's real Blob)
    let resolveSlowBlob!: (text: string) => void;
    const slowBlobPromise = new Promise<string>((resolve) => {
      resolveSlowBlob = resolve;
    });
    const slowBlob = new Blob(['placeholder']);
    Object.defineProperty(slowBlob, 'text', {
      value: () => slowBlobPromise,
    });

    // Frame 3: Fast real Blob (uses native Blob.text()/FileReader path)
    const fastBlob = new Blob([
      JSON.stringify({
        serverContent: {
          outputTranscription: { text: 'Second ordered output' },
        },
      }),
    ]);

    ws.simulateMessage(slowBlob);
    ws.simulateMessage(fastBlob);
    // Frame 4: Synchronous string arriving while Blobs are pending must also stay ordered after Frame 3
    ws.simulateMessage(
      JSON.stringify({
        serverContent: {
          turnComplete: true,
          interactionStatus: 'IDLE',
        },
      }),
    );

    // Before slowBlob resolves, frames 2, 3, 4 must NOT have emitted yet
    expect(events).toEqual([
      { type: 'setup_complete' },
      { type: 'input_transcript', text: 'Xin chào 世界' },
    ]);

    resolveSlowBlob(
      JSON.stringify({
        serverContent: {
          outputTranscription: { text: 'First ordered output' },
        },
      }),
    );

    // Wait for async FileReader / Promise queue drain in jsdom (real timers for microtask/FileReader)
    await vi.waitFor(() => {
      expect(events).toHaveLength(5);
    });

    expect(events).toEqual([
      { type: 'setup_complete' },
      { type: 'input_transcript', text: 'Xin chào 世界' },
      { type: 'output_transcript', text: 'First ordered output' },
      { type: 'output_transcript', text: 'Second ordered output' },
      { type: 'turn_complete', interactionStatus: 'IDLE' },
    ]);
  });

  it('TC-07: handles sessionResumptionUpdate and goAway without overwriting valid handle on resumable=false', () => {
    const { client, ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));

    ws.simulateMessage(
      JSON.stringify({
        sessionResumptionUpdate: { resumable: true, newHandle: 'h-1' },
      }),
    );
    expect(client.getResumptionHandle()).toBe('h-1');
    expect(events).toContainEqual({ type: 'resumption_update', handle: 'h-1' });

    ws.simulateMessage(
      JSON.stringify({
        sessionResumptionUpdate: { resumable: false, newHandle: '' },
      }),
    );
    expect(client.getResumptionHandle()).toBe('h-1');
    expect(events).toContainEqual({
      type: 'error',
      error: expect.objectContaining({ code: 'LL-LIVE-405' }),
    });

    ws.simulateMessage(JSON.stringify({ goAway: { timeLeft: '45s' } }));
    expect(events).toContainEqual({ type: 'go_away', timeLeftMs: 45_000 });
  });

  it('forwards translationConfig inside setup.generationConfig for Live Interpret', () => {
    const { ws } = setupConnectedClient({
      translationConfig: {
        targetLanguageCode: 'en-US',
        echoTargetLanguage: true,
      },
    });
    ws.simulateOpen();

    const setupMsg = JSON.parse(ws.sent[0]) as {
      setup: { generationConfig: Record<string, unknown> };
    };
    expect(setupMsg.setup.generationConfig.translationConfig).toEqual({
      targetLanguageCode: 'en-US',
      echoTargetLanguage: true,
    });
  });

  it('Review Focus #2: swallows delayed turnComplete after interrupted=true while emitting turn_complete for subsequent normal turns', () => {
    const { ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));

    // Interrupted turn followed by delayed turnComplete
    ws.simulateMessage(JSON.stringify({ serverContent: { interrupted: true } }));
    ws.simulateMessage(JSON.stringify({ serverContent: { turnComplete: true } }));

    // Next normal turn
    ws.simulateMessage(
      JSON.stringify({
        serverContent: {
          modelTurn: {
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AUDIO24K' } }],
          },
        },
      }),
    );
    ws.simulateMessage(JSON.stringify({ serverContent: { turnComplete: true } }));

    expect(events).toEqual([
      { type: 'setup_complete' },
      { type: 'interrupted' },
      { type: 'audio_24k', base64Pcm: 'AUDIO24K' },
      { type: 'turn_complete' },
    ]);
  });

  it('Review Focus #2b: clears barge-in guard if a fresh modelTurn starts before any delayed turnComplete', () => {
    const { ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));

    ws.simulateMessage(JSON.stringify({ serverContent: { interrupted: true } }));
    ws.simulateMessage(
      JSON.stringify({
        serverContent: {
          modelTurn: {
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'NEW_TURN_PCM' } }],
          },
        },
      }),
    );
    ws.simulateMessage(JSON.stringify({ serverContent: { turnComplete: true } }));

    expect(events).toEqual([
      { type: 'setup_complete' },
      { type: 'interrupted' },
      { type: 'audio_24k', base64Pcm: 'NEW_TURN_PCM' },
      { type: 'turn_complete' },
    ]);
  });

  it('TC-06: emits usage_update with tpmWarning based on 75% of tpmLimit (default 65000) and LL-LIVE-404 when >= tpmLimit', () => {
    const { ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));

    ws.simulateMessage(JSON.stringify({ usageMetadata: { totalTokenCount: 48_749 } }));
    ws.simulateMessage(JSON.stringify({ usageMetadata: { totalTokenCount: 49_000 } }));
    ws.simulateMessage(JSON.stringify({ usageMetadata: { totalTokenCount: 65_000 } }));

    expect(events).toContainEqual({
      type: 'usage_update',
      totalTokens: 48_749,
      tpmWarning: false,
    });
    expect(events).toContainEqual({
      type: 'usage_update',
      totalTokens: 49_000,
      tpmWarning: true,
    });
    expect(events).toContainEqual({
      type: 'error',
      error: expect.objectContaining({ code: 'LL-LIVE-404' }),
    });
  });

  it('BR-20 & BR-30: guards sendClientContent when isSessionIdle===false or allowClientContent===false', () => {
    const turns = [
      {
        role: 'user' as const,
        parts: [
          { inlineData: { mimeType: 'image/webp', data: 'IMG_B64' } },
          { text: 'Describe this picture.' },
        ],
      },
    ];

    const idleGuard = setupConnectedClient({ allowClientContent: true });
    idleGuard.ws.simulateOpen();
    idleGuard.ws.simulateMessage(JSON.stringify({ setupComplete: {} }));

    expect(idleGuard.client.sendClientContent(turns, false, false)).toBe(false);
    expect(idleGuard.client.sendClientContent(turns, false, true)).toBe(true);
    expect(JSON.parse(idleGuard.ws.sent[1])).toEqual({
      clientContent: { turns, turnComplete: false },
    });

    const translateGuard = setupConnectedClient({ allowClientContent: false });
    translateGuard.ws.simulateOpen();
    translateGuard.ws.simulateMessage(JSON.stringify({ setupComplete: {} }));
    expect(translateGuard.client.sendClientContent(turns, true, true)).toBe(false);
  });

  it('maps close codes 1008 (auth) -> LL-AUTH-102, 1007 & 1008 (model error) -> LL-NET-207, 1006 -> LL-NET-202 and handles clean disconnect', () => {
    const cases: Array<{
      code: number;
      reason: string;
      expectedError: string;
      expectedRecoveryAction?: string;
      expectedRetryable?: boolean;
    }> = [
      { code: 1008, reason: 'server_closed', expectedError: 'LL-AUTH-102' },
      {
        code: 1008,
        reason: 'Model gemini-x is not found',
        expectedError: 'LL-NET-207',
        expectedRecoveryAction: 'SELECT_MODEL',
        expectedRetryable: false,
      },
      {
        code: 1007,
        reason: 'unsupported_config',
        expectedError: 'LL-NET-207',
        expectedRecoveryAction: 'SELECT_MODEL',
        expectedRetryable: false,
      },
      { code: 1006, reason: 'server_closed', expectedError: 'LL-NET-202' },
    ];

    for (const tc of cases) {
      const { ws, events } = setupConnectedClient();
      ws.simulateOpen();
      ws.simulateMessage(JSON.stringify({ setupComplete: {} }));
      ws.simulateServerClose(tc.code, tc.reason);

      const errEv = events.find((e) => e.type === 'error');
      expect(errEv).toBeDefined();
      if (errEv?.type === 'error') {
        expect(errEv.error.code).toBe(tc.expectedError);
        expect(errEv.error.wsCloseCode).toBe(tc.code);
        if (tc.expectedRecoveryAction !== undefined) {
          expect(errEv.error.recoveryAction).toBe(tc.expectedRecoveryAction);
        }
        if (tc.expectedRetryable !== undefined) {
          expect(errEv.error.retryable).toBe(tc.expectedRetryable);
        }
      }
      expect(events).toContainEqual({ type: 'closed', code: tc.code, reason: tc.reason });
    }

    // Clean disconnect emits closed without error
    const clean = setupConnectedClient();
    const unsub = clean.client.onEvent(() => {});
    unsub();
    clean.ws.simulateOpen();
    clean.ws.simulateMessage(JSON.stringify({ setupComplete: {} }));
    clean.client.disconnect();

    expect(clean.events.some((e) => e.type === 'error')).toBe(false);
    expect(clean.events).toContainEqual({
      type: 'closed',
      code: 1000,
      reason: 'client_disconnect',
    });
  });

  it('handles interimInputTranscription and malformed server frames safely with LL-LIVE-406', () => {
    const { ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));
    ws.simulateMessage('{bad-json');
    ws.simulateMessage(
      JSON.stringify({
        serverContent: { interimInputTranscription: { text: 'hel' } },
      }),
    );

    const errEv = events.find((e) => e.type === 'error');
    expect(errEv?.type).toBe('error');
    if (errEv?.type === 'error') {
      expect(errEv.error.code).toBe('LL-LIVE-406');
    }
    expect(events).toContainEqual({ type: 'interim_input_transcript', text: 'hel' });
  });

  it('resets inboundQueue and pendingAsyncFrames on reconnect so a stalled Blob on connection 1 cannot stall connection 2', async () => {
    vi.useRealTimers();
    const sockets: MockWebSocket[] = [];
    const client = new LiveWsClient((url) => {
      const ws = new MockWebSocket(url);
      sockets.push(ws);
      return ws;
    });
    const events: LiveClientEvent[] = [];
    client.onEvent((ev) => events.push(ev));

    // Connection 1 receives a stalled Blob that never resolves before reconnect
    client.connect(createBaseOpts());
    const ws1 = sockets[0];
    ws1.simulateOpen();
    ws1.simulateMessage(JSON.stringify({ setupComplete: {} }));
    expect(client.isSetupComplete()).toBe(true);

    let resolveConn1Blob!: (text: string) => void;
    const stalledBlob1 = new Blob(['stalled']);
    Object.defineProperty(stalledBlob1, 'text', {
      value: () =>
        new Promise<string>((resolve) => {
          resolveConn1Blob = resolve;
        }),
    });
    ws1.simulateMessage(stalledBlob1);
    await Promise.resolve();

    // Reconnect (connection 2): synchronous setupComplete must process immediately without stalling
    client.connect(createBaseOpts());
    const ws2 = sockets[1];
    ws2.simulateOpen();
    ws2.simulateMessage(JSON.stringify({ setupComplete: {} }));

    expect(client.isSetupComplete()).toBe(true);
    expect(events.filter((e) => e.type === 'setup_complete')).toHaveLength(2);

    // Queue a pending Blob on connection 2, then resolve stalledBlob1 from connection 1;
    // conn 1's stale finally must not decrement conn 2's pendingAsyncFrames counter.
    let resolveConn2Blob!: (text: string) => void;
    const blob2 = new Blob(['conn2']);
    Object.defineProperty(blob2, 'text', {
      value: () =>
        new Promise<string>((resolve) => {
          resolveConn2Blob = resolve;
        }),
    });
    ws2.simulateMessage(blob2);
    await Promise.resolve();

    resolveConn1Blob(JSON.stringify({ serverContent: { outputTranscription: { text: 'stale' } } }));
    await Promise.resolve();
    await Promise.resolve();

    // String frame on conn 2 must still queue behind blob2
    ws2.simulateMessage(JSON.stringify({ serverContent: { turnComplete: true } }));
    expect(events.some((e) => e.type === 'turn_complete')).toBe(false);

    resolveConn2Blob(
      JSON.stringify({ serverContent: { outputTranscription: { text: 'conn2-text' } } }),
    );
    await vi.waitFor(() => {
      expect(events.some((e) => e.type === 'turn_complete')).toBe(true);
    });

    expect(events).toEqual([
      { type: 'setup_complete' },
      { type: 'setup_complete' },
      { type: 'output_transcript', text: 'conn2-text' },
      { type: 'turn_complete' },
    ]);
  });

  it('strips Gemini native expressive markup tags from outputTranscription without touching normal text or HTML', () => {
    const { ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateMessage(JSON.stringify({ setupComplete: {} }));

    ws.simulateMessage(
      JSON.stringify({
        serverContent: {
          outputTranscription: {
            text: '<speaker>Professional</speaker>今日の会議は三時から始まります。',
          },
        },
      }),
    );
    ws.simulateMessage(
      JSON.stringify({
        serverContent: {
          outputTranscription: { text: '<speaker_test>こんにちは' },
        },
      }),
    );
    ws.simulateMessage(
      JSON.stringify({
        serverContent: {
          outputTranscription: { text: '<pitch><speaker A>' },
        },
      }),
    );

    expect(events).toEqual([
      { type: 'setup_complete' },
      { type: 'output_transcript', text: '今日の会議は三時から始まります。' },
      { type: 'output_transcript', text: 'こんにちは' },
    ]);
  });

  it('omits inputAudioTranscription.languageCodes and applies sub-15K compression when configured for Live Interpret', () => {
    const { ws } = setupConnectedClient({
      modelId: 'gemini-4-live-translate',
      inputLanguageCodes: ['en-US'],
      omitInputLanguageCodes: true,
      compressionTriggerTokens: '14000',
      slidingWindowTargetTokens: '10000',
      translationConfig: {
        targetLanguageCode: 'en-US',
        echoTargetLanguage: true,
      },
      allowClientContent: false,
      tpmLimit: 20_000,
    });

    ws.simulateOpen();
    const sentSetup = JSON.parse(ws.sent[0]!) as { setup: Record<string, unknown> };
    expect(sentSetup.setup.inputAudioTranscription).toEqual({});
    expect(sentSetup.setup.contextWindowCompression).toEqual({
      triggerTokens: '14000',
      slidingWindow: { targetTokens: '10000' },
    });
    expect(sentSetup.setup.generationConfig).toMatchObject({
      translationConfig: {
        targetLanguageCode: 'en-US',
        echoTargetLanguage: true,
      },
    });
  });

  it('omits silenceDurationMs when disableAutoVad is true even if vadSilenceMs is supplied', () => {
    const { ws } = setupConnectedClient({
      disableAutoVad: true,
      vadSilenceMs: 1200,
    });

    ws.simulateOpen();
    const sentSetup = JSON.parse(ws.sent[0]!) as { setup: Record<string, unknown> };
    expect(sentSetup.setup.realtimeInputConfig).toEqual({
      automaticActivityDetection: { disabled: true },
    });
  });

  it('scrubs secrets and preserves wsCloseReason on 1007 close frames', () => {
    const { ws, events } = setupConnectedClient();
    ws.simulateOpen();
    ws.simulateServerClose(1007, 'Unknown name "languageCodes" key=AIzaSySecret12345');

    const errEvents = events.filter((e) => e.type === 'error');
    expect(errEvents).toHaveLength(1);
    if (errEvents[0].type === 'error') {
      expect(errEvents[0].error.code).toBe('LL-NET-207');
      expect(errEvents[0].error.wsCloseCode).toBe(1007);
      expect(errEvents[0].error.safeContext?.wsCloseReason).toBe(
        'Unknown name "languageCodes" key=[REDACTED]',
      );
      expect(JSON.stringify(errEvents[0].error)).not.toContain('AIzaSySecret12345');
    }
  });
});
