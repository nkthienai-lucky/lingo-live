import { createAppError, LingoAppError } from '../core/errors/AppError';
import {
  LiveWsClient,
  type LiveClientEvent,
  type LiveWsLike,
  type WebSocketFactory,
} from '../core/gemini/LiveWsClient';
import { resolveModelFallbackCandidates } from '../core/gemini/modelFallback';
import { useAppStore } from './appStore';
import { useSessionStore } from './sessionStore';

/**
 * On-device voice preview ("Nghe thử", `UX-STG-34`, decision `D-3`). Nothing is redistributed: on
 * click we open one short Live session with the learner's own key, ask the model to read a fixed
 * greeting with the chosen `voiceName`, play the 24 kHz PCM it returns, and close the socket. The
 * clip is kept in memory per (voice, language) so replays cost no quota. Nothing is persisted.
 */

/** Hard stop for the whole attempt (connect + setup + first audio). */
export const VOICE_PREVIEW_TOTAL_TIMEOUT_MS = 15_000;
/** Max audio we keep once the first chunk arrives (~8 s of speech). */
export const VOICE_PREVIEW_AUDIO_CAP_MS = 8_000;
/** 8 s of 24 kHz mono PCM16 = 384 000 B, as base64 (x4/3). */
export const VOICE_PREVIEW_MAX_BASE64_BYTES = 512_000;
const CACHE_MAX_ENTRIES = 16;

const GREETINGS: Readonly<Record<string, string>> = {
  en: 'Hello, nice to meet you. Let us practice speaking together.',
  zh: '你好，很高兴认识你。我们一起练习说话吧。',
  ja: 'こんにちは、はじめまして。一緒に話す練習をしましょう。',
  ko: '안녕하세요, 만나서 반갑습니다. 같이 말하기 연습을 해요.',
};

/** One-line greeting the model must read verbatim; unknown (custom) languages fall back to English. */
export function getVoicePreviewGreeting(language: string): string {
  const key = language.toLowerCase();
  return Object.hasOwn(GREETINGS, key) ? GREETINGS[key]! : GREETINGS.en!;
}

const SYSTEM_INSTRUCTION =
  'You are a voice sample. Read aloud exactly the sentence the user gives, in its own language, ' +
  'at a natural pace. Say nothing else.';

const cache = new Map<string, string[]>();

function cacheKey(voice: string, language: string): string {
  return `${voice}|${language.toLowerCase()}`;
}

export function hasCachedVoicePreview(voice: string, language: string): boolean {
  return cache.has(cacheKey(voice, language));
}

export function clearVoicePreviewCache(): void {
  cache.clear();
}

function defaultWebSocketFactory(url: string): LiveWsLike {
  return new globalThis.WebSocket(url) as unknown as LiveWsLike;
}

const RATE_LIMIT_REASON = /quota|exhaust|rate.?limit|429/i;

export interface VoicePreviewOptions {
  voice: string;
  language: string;
  wsFactory?: WebSocketFactory;
}

export interface VoicePreviewHandle {
  /** Resolves once playback finished (or was cancelled); rejects with a `LingoAppError`. */
  done: Promise<void>;
  /** Aborts: closes the socket, flushes playback, resolves `done`. Safe to call repeatedly. */
  cancel(): void;
}

/**
 * Starts a preview. MUST be called synchronously from the click handler: `initOnUserGesture()` runs
 * before any `await` (ADR-002, iOS Safari). Preconditions are reported via the rejected `done`.
 */
export function startVoicePreview(options: VoicePreviewOptions): VoicePreviewHandle {
  const { voice, language } = options;
  const app = useAppStore.getState();
  const adapters = app.adapters;
  const audio = adapters?.audio;
  // First statement with side effects: create/resume the AudioContext inside the gesture.
  const initPromise: Promise<void> = audio
    ? audio.initOnUserGesture().catch(() => {
        throw createAppError('LL-AUD-304');
      })
    : Promise.resolve();
  initPromise.catch(() => undefined);

  let cancelled = false;
  let client: LiveWsClient | null = null;
  let cancelHook: (() => void) | null = null;

  const cancel = () => {
    if (cancelled) {
      return;
    }
    cancelled = true;
    client?.disconnect();
    audio?.flushPlayback();
    cancelHook?.();
  };

  const run = async (): Promise<void> => {
    if (!adapters || !audio) {
      throw createAppError('LL-AUD-304');
    }
    if (useSessionStore.getState().sessionState !== 'Idle') {
      return;
    }
    if (!app.isSecureContext) {
      throw createAppError('LL-AUD-301');
    }
    await initPromise;
    if (cancelled) {
      return;
    }
    const key = cacheKey(voice, language);
    const cached = cache.get(key);
    if (cached) {
      await audio.playPcm24kChunks(cached, { rate: 1.0 });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw createAppError('LL-NET-201');
    }
    const hasKey = app.apiKeys.some((k) => k.id === app.activeKeyId || k.isActive);
    if (!hasKey) {
      throw createAppError('LL-AUTH-101');
    }
    let activeKey: Awaited<ReturnType<typeof adapters.keyStorage.getActiveKey>>;
    try {
      activeKey = await adapters.keyStorage.getActiveKey();
    } catch {
      throw createAppError('LL-AUTH-103');
    }
    if (cancelled) {
      return;
    }
    if (!activeKey || !activeKey.rawApiKey.trim()) {
      throw createAppError('LL-AUTH-101');
    }
    // BR-01: never a literal model id; configured one first, then whatever discovery found.
    const modelId = resolveModelFallbackCandidates(
      app.settings.liveModelId,
      activeKey.profile.discoveredLiveModels,
      1,
    )[0];
    if (!modelId?.trim()) {
      throw createAppError('LL-NET-207');
    }

    const chunks = await collectAudio({
      apiKey: activeKey.rawApiKey,
      modelId,
      voice,
      greeting: getVoicePreviewGreeting(language),
      wsFactory: options.wsFactory ?? defaultWebSocketFactory,
      onClient: (c) => {
        client = c;
      },
      onCancel: (hook) => {
        cancelHook = hook;
      },
      isCancelled: () => cancelled,
    });
    client = null;
    if (cancelled || !chunks) {
      return;
    }
    if (cache.size >= CACHE_MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) {
        cache.delete(oldest);
      }
    }
    cache.set(key, chunks);
    await audio.playPcm24kChunks(chunks, { rate: 1.0 });
  };

  return { done: run(), cancel };
}

interface CollectParams {
  apiKey: string;
  modelId: string;
  voice: string;
  greeting: string;
  wsFactory: WebSocketFactory;
  onClient: (client: LiveWsClient) => void;
  onCancel: (hook: () => void) => void;
  isCancelled: () => boolean;
}

/** Opens the Live socket, gates the prompt on `setupComplete`, returns PCM chunks to `turnComplete`. */
function collectAudio(p: CollectParams): Promise<string[] | null> {
  return new Promise((resolve, reject) => {
    const client = new LiveWsClient(p.wsFactory);
    p.onClient(client);
    const chunks: string[] = [];
    let bytes = 0;
    let settled = false;
    let pendingError: LingoAppError | null = null;
    let audioTimer: ReturnType<typeof setTimeout> | null = null;

    const totalTimer = setTimeout(() => {
      finish(chunks.length > 0 ? null : createAppError('LL-LIVE-401'));
    }, VOICE_PREVIEW_TOTAL_TIMEOUT_MS);

    const finish = (err: LingoAppError | null, aborted = false) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(totalTimer);
      if (audioTimer) {
        clearTimeout(audioTimer);
      }
      unsubscribe();
      client.disconnect();
      if (aborted) {
        resolve(null);
      } else if (err) {
        reject(err);
      } else {
        resolve(chunks.length > 0 ? chunks : null);
      }
    };
    p.onCancel(() => finish(null, true));

    const unsubscribe = client.onEvent((ev: LiveClientEvent) => {
      if (settled) {
        return;
      }
      switch (ev.type) {
        case 'setup_complete':
          // Nothing leaves the client before setupComplete (SPEC-API-01).
          client.sendClientContent(
            [
              {
                role: 'user',
                parts: [{ text: `Read exactly this sentence and say nothing else: ${p.greeting}` }],
              },
            ],
            true,
            true,
          );
          break;
        case 'audio_24k':
          chunks.push(ev.base64Pcm);
          bytes += ev.base64Pcm.length;
          audioTimer ??= setTimeout(() => finish(null), VOICE_PREVIEW_AUDIO_CAP_MS);
          if (bytes >= VOICE_PREVIEW_MAX_BASE64_BYTES) {
            finish(null);
          }
          break;
        case 'turn_complete':
          finish(chunks.length > 0 ? null : createAppError('LL-NET-202'));
          break;
        case 'error':
          // A bare transport error is followed by `closed`, whose reason tells 429 apart.
          if (ev.error.code === 'LL-NET-202') {
            pendingError = ev.error;
          } else {
            finish(ev.error);
          }
          break;
        case 'closed':
          if (chunks.length > 0) {
            finish(null);
          } else if (ev.code === 1013 || (ev.reason && RATE_LIMIT_REASON.test(ev.reason))) {
            finish(createAppError('LL-NET-205'));
          } else {
            finish(pendingError ?? createAppError('LL-NET-202'));
          }
          break;
        default:
          break;
      }
    });

    client.connect({
      apiKey: p.apiKey,
      modelId: p.modelId,
      systemInstruction: SYSTEM_INSTRUCTION,
      voiceName: p.voice,
      omitInputLanguageCodes: true,
      disableAutoVad: true,
      allowClientContent: true,
    });
    if (p.isCancelled()) {
      finish(null, true);
    }
  });
}
