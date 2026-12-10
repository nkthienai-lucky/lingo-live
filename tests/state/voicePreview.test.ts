import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LingoAppError } from '../../src/core/errors/AppError';
import type { LiveWsLike } from '../../src/core/gemini/LiveWsClient';
import { useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import {
  clearVoicePreviewCache,
  getVoicePreviewGreeting,
  hasCachedVoicePreview,
  startVoicePreview,
  VOICE_PREVIEW_AUDIO_CAP_MS,
} from '../../src/state/voicePreview';

const SECRET = 'AIzaSyVoicePreviewSecret123';

class FakeWs implements LiveWsLike {
  binaryType = 'blob';
  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  closeCalls = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string | ArrayBuffer | Blob }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(public readonly url: string) {}
  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(code?: number, reason?: string): void {
    this.closeCalls += 1;
    this.readyState = 3;
    this.onclose?.({ code: code ?? 1000, reason });
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  push(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
  serverClose(code: number, reason?: string): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

const audioFrame = (data: string) => ({
  serverContent: {
    modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data } }] },
  },
});
const tick = () => new Promise((r) => setTimeout(r, 0));

interface Harness {
  sockets: FakeWs[];
  order: string[];
  audio: {
    initOnUserGesture: ReturnType<typeof vi.fn>;
    playPcm24kChunks: ReturnType<typeof vi.fn>;
    flushPlayback: ReturnType<typeof vi.fn>;
  };
  factory: (url: string) => LiveWsLike;
}

function install(opts: { key?: boolean; models?: string[]; secure?: boolean } = {}): Harness {
  const sockets: FakeWs[] = [];
  const order: string[] = [];
  const audio = {
    initOnUserGesture: vi.fn(() => {
      order.push('init');
      return Promise.resolve();
    }),
    playPcm24kChunks: vi.fn(() => Promise.resolve()),
    flushPlayback: vi.fn(),
  };
  const hasKey = opts.key !== false;
  useAppStore.setState({
    isSecureContext: opts.secure ?? true,
    activeKeyId: hasKey ? 'k1' : null,
    apiKeys: hasKey
      ? [{ id: 'k1', label: 'k', apiKey: '', isActive: true, updatedAt: 1 } as never]
      : [],
    settings: { ...useAppStore.getState().settings, liveModelId: '' },
    adapters: {
      audio,
      keyStorage: {
        getActiveKey: vi.fn(() =>
          Promise.resolve(
            hasKey
              ? {
                  rawApiKey: SECRET,
                  profile: { discoveredLiveModels: opts.models ?? ['gemini-4-live'] },
                }
              : null,
          ),
        ),
      },
    } as never,
  });
  return {
    sockets,
    order,
    audio,
    factory: (url) => {
      order.push('ws');
      const ws = new FakeWs(url);
      sockets.push(ws);
      return ws;
    },
  };
}

async function openAndSetup(h: Harness): Promise<FakeWs> {
  await vi.waitFor(() => expect(h.sockets.length).toBe(1));
  const ws = h.sockets[0]!;
  ws.open();
  ws.push({ setupComplete: {} });
  return ws;
}

beforeEach(() => {
  resetSessionStoreForTesting();
  clearVoicePreviewCache();
});
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

describe('startVoicePreview (UX-STG-34, D-3)', () => {
  it('unlocks the AudioContext synchronously, before any await or socket', () => {
    const h = install();
    const handle = startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory });
    expect(h.audio.initOnUserGesture).toHaveBeenCalledTimes(1);
    expect(h.sockets.length).toBe(0);
    handle.cancel();
    return handle.done;
  });

  it('sends nothing before setupComplete, then one prompt turn, plays and caches the clip', async () => {
    const h = install();
    const handle = startVoicePreview({ voice: 'Puck', language: 'ja', wsFactory: h.factory });
    await vi.waitFor(() => expect(h.sockets.length).toBe(1));
    const ws = h.sockets[0]!;
    expect(ws.sent.length).toBe(0);
    ws.open();
    expect(ws.sent.length).toBe(1);
    expect(ws.sent[0]).toHaveProperty('setup');
    const setup = (ws.sent[0] as { setup: Record<string, unknown> }).setup;
    expect(JSON.stringify(setup)).toContain('"voiceName":"Puck"');
    expect(setup.model).toBe('models/gemini-4-live');
    await tick();
    expect(ws.sent.length).toBe(1);
    ws.push({ setupComplete: {} });
    expect(ws.sent.length).toBe(2);
    const turn = JSON.stringify(ws.sent[1]);
    expect(turn).toContain('clientContent');
    expect(turn).toContain(getVoicePreviewGreeting('ja'));
    ws.push(audioFrame('AAAA'));
    ws.push(audioFrame('BBBB'));
    ws.push({ serverContent: { turnComplete: true } });
    await handle.done;
    expect(h.audio.playPcm24kChunks).toHaveBeenCalledWith(['AAAA', 'BBBB'], { rate: 1.0 });
    expect(ws.closeCalls).toBeGreaterThan(0);
    expect(hasCachedVoicePreview('Puck', 'ja')).toBe(true);
  });

  it('cache hit plays without opening a socket', async () => {
    const h = install();
    const first = startVoicePreview({ voice: 'Kore', language: 'en', wsFactory: h.factory });
    const ws = await openAndSetup(h);
    ws.push(audioFrame('CCCC'));
    ws.push({ serverContent: { turnComplete: true } });
    await first.done;
    await startVoicePreview({ voice: 'Kore', language: 'en', wsFactory: h.factory }).done;
    expect(h.sockets.length).toBe(1);
    expect(h.audio.playPcm24kChunks).toHaveBeenCalledTimes(2);
  });

  it('reports no key, offline, insecure and missing Live model without opening a socket', async () => {
    let h = install({ key: false });
    await expect(
      startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory }).done,
    ).rejects.toMatchObject({ code: 'LL-AUTH-101' });
    expect(h.sockets.length).toBe(0);

    h = install();
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    await expect(
      startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory }).done,
    ).rejects.toMatchObject({ code: 'LL-NET-201' });
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

    h = install({ secure: false });
    await expect(
      startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory }).done,
    ).rejects.toMatchObject({ code: 'LL-AUD-301' });

    h = install({ models: [] });
    await expect(
      startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory }).done,
    ).rejects.toMatchObject({ code: 'LL-NET-207' });
    expect(h.sockets.length).toBe(0);
  });

  it('maps a quota close to LL-NET-205 and never leaves the promise hanging', async () => {
    const h = install();
    const handle = startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory });
    await vi.waitFor(() => expect(h.sockets.length).toBe(1));
    h.sockets[0]!.serverClose(1011, 'RESOURCE_EXHAUSTED: quota exceeded');
    await expect(handle.done).rejects.toMatchObject({ code: 'LL-NET-205' });
    expect(h.audio.playPcm24kChunks).not.toHaveBeenCalled();
  });

  it('times out with LL-LIVE-401 when the server never answers', async () => {
    vi.useFakeTimers();
    const h = install();
    const handle = startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory });
    const assertion = expect(handle.done).rejects.toBeInstanceOf(LingoAppError);
    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;
  });

  it('stops collecting at the audio cap and plays what it has', async () => {
    vi.useFakeTimers();
    const h = install();
    const handle = startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory });
    await vi.advanceTimersByTimeAsync(1);
    const ws = h.sockets[0]!;
    ws.open();
    ws.push({ setupComplete: {} });
    await vi.advanceTimersByTimeAsync(1);
    ws.push(audioFrame('DDDD'));
    await vi.advanceTimersByTimeAsync(VOICE_PREVIEW_AUDIO_CAP_MS + 10);
    await handle.done;
    expect(h.audio.playPcm24kChunks).toHaveBeenCalledWith(['DDDD'], { rate: 1.0 });
  });

  it('cancel mid-stream closes the socket, flushes audio, resolves and caches nothing', async () => {
    const h = install();
    const handle = startVoicePreview({ voice: 'Fenrir', language: 'en', wsFactory: h.factory });
    const ws = await openAndSetup(h);
    ws.push(audioFrame('EEEE'));
    handle.cancel();
    await expect(handle.done).resolves.toBeUndefined();
    expect(ws.closeCalls).toBeGreaterThan(0);
    expect(h.audio.flushPlayback).toHaveBeenCalled();
    expect(h.audio.playPcm24kChunks).not.toHaveBeenCalled();
    expect(hasCachedVoicePreview('Fenrir', 'en')).toBe(false);
  });

  it('keeps the key out of errors; only the socket URL carries it', async () => {
    const h = install();
    const handle = startVoicePreview({ voice: 'Puck', language: 'en', wsFactory: h.factory });
    await vi.waitFor(() => expect(h.sockets.length).toBe(1));
    const ws = h.sockets[0]!;
    expect(ws.url).toContain('key=');
    ws.serverClose(1008, `denied for key=${SECRET}`);
    const err = await handle.done.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LingoAppError);
    const dump = JSON.stringify(err) + String((err as Error).message);
    expect(dump).not.toContain(SECRET);
    expect(dump).not.toContain('?key=');
  });
});
