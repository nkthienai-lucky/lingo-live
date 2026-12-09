import { createAppError, type LingoAppError } from '../errors/AppError';
import { parseProtoDurationMs } from './protoDuration';

const WS_BASE_URL = 'wss://generativelanguage.googleapis.com/ws';
const BIDI_SERVICE = 'google.ai.generativelanguage.v1beta.GenerativeService';
const WS_OPEN_READY_STATE = 1;
const WS_CLOSING_READY_STATE = 2;
const WS_CLOSED_READY_STATE = 3;
const SETUP_TIMEOUT_MS = 10_000;
const DEFAULT_TPM_LIMIT = 65_000;
const DEFAULT_VAD_SILENCE_MS = 1200;
const TPM_WARNING_RATIO = 0.75;

/** Platform-agnostic WebSocket contract injected by Web/Native adapters. */
export interface LiveWsLike {
  binaryType: string;
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: string | ArrayBuffer | Blob }) => void) | null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

/** Factory creating a WebSocket-like transport for a target Gemini Live URL. */
export type WebSocketFactory = (url: string) => LiveWsLike;

/** Translation configuration extension used by `Live Interpret` (`BR-30`). */
export interface TranslationConfig {
  targetLanguageCode: string;
  echoTargetLanguage: boolean;
}

/** Configuration options for establishing a Gemini Live BidiGenerateContent session. */
export interface LiveSetupOptions {
  apiKey: string;
  modelId: string;
  systemInstruction: string;
  voiceName?: string;
  inputLanguageCodes?: string[];
  omitInputLanguageCodes?: boolean;
  disableAutoVad?: boolean;
  vadSilenceMs?: 800 | 1200 | 2500;
  resumptionHandle?: string;
  tpmLimit?: number;
  allowClientContent?: boolean;
  compressionTriggerTokens?: string;
  slidingWindowTargetTokens?: string;
  ephemeralToken?: string;
  translationConfig?: TranslationConfig;
}

/** Canonical turn payload for static prompts/images sent via `clientContent`. */
export interface LiveClientContentTurn {
  role: 'user';
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
}

/** Domain events emitted by `LiveWsClient` to session state machines. */
export type LiveClientEvent =
  | { type: 'setup_complete' }
  | { type: 'audio_24k'; base64Pcm: string }
  | { type: 'interim_input_transcript'; text: string }
  | { type: 'input_transcript'; text: string }
  | { type: 'output_transcript'; text: string }
  | { type: 'interrupted' }
  | { type: 'turn_complete'; interactionStatus?: 'IN_PROGRESS' | 'IDLE' }
  | { type: 'resumption_update'; handle: string }
  | { type: 'go_away'; timeLeftMs: number }
  | { type: 'usage_update'; totalTokens: number; tpmWarning: boolean }
  | { type: 'closed'; code: number; reason?: string }
  | { type: 'error'; error: LingoAppError };

interface RawServerPart {
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
}

interface RawServerContent {
  modelTurn?: {
    parts?: RawServerPart[];
  };
  interimInputTranscription?: { text?: string };
  inputTranscription?: { text?: string };
  outputTranscription?: { text?: string };
  interrupted?: boolean;
  turnComplete?: boolean;
  interactionStatus?: string;
}

interface RawServerMessage {
  setupComplete?: unknown;
  serverContent?: RawServerContent;
  sessionResumptionUpdate?: {
    resumable?: boolean;
    newHandle?: string;
  };
  goAway?: {
    timeLeft?: string;
  };
  usageMetadata?: {
    totalTokenCount?: number;
  };
}

function buildLiveEndpointUrl(opts: LiveSetupOptions): string {
  if (opts.ephemeralToken) {
    return `${WS_BASE_URL}/${BIDI_SERVICE}.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
      opts.ephemeralToken,
    )}`;
  }
  return `${WS_BASE_URL}/${BIDI_SERVICE}.BidiGenerateContent?key=${encodeURIComponent(
    opts.apiKey,
  )}`;
}

function buildSetupPayload(opts: LiveSetupOptions): string {
  const model = opts.modelId.startsWith('models/') ? opts.modelId : `models/${opts.modelId}`;

  const generationConfig: Record<string, unknown> = {
    responseModalities: ['AUDIO'],
  };
  if (opts.voiceName) {
    generationConfig.speechConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: opts.voiceName },
      },
    };
  }
  if (opts.translationConfig) {
    generationConfig.translationConfig = {
      targetLanguageCode: opts.translationConfig.targetLanguageCode,
      echoTargetLanguage: opts.translationConfig.echoTargetLanguage,
    };
  }

  const automaticActivityDetection: Record<string, unknown> = {
    disabled: Boolean(opts.disableAutoVad),
  };
  if (!opts.disableAutoVad) {
    automaticActivityDetection.silenceDurationMs = opts.vadSilenceMs ?? DEFAULT_VAD_SILENCE_MS;
  }

  const compression: Record<string, unknown> = {
    slidingWindow: opts.slidingWindowTargetTokens
      ? { targetTokens: opts.slidingWindowTargetTokens }
      : {},
  };
  if (opts.compressionTriggerTokens) {
    compression.triggerTokens = opts.compressionTriggerTokens;
  }

  const setup: Record<string, unknown> = {
    model,
    generationConfig,
    systemInstruction: {
      parts: [{ text: opts.systemInstruction }],
    },
    inputAudioTranscription:
      !opts.omitInputLanguageCodes && opts.inputLanguageCodes?.length
        ? { languageCodes: opts.inputLanguageCodes }
        : {},
    outputAudioTranscription: {},
    realtimeInputConfig: {
      automaticActivityDetection,
    },
    contextWindowCompression: compression,
    sessionResumption: opts.resumptionHandle ? { handle: opts.resumptionHandle } : {},
  };

  return JSON.stringify({ setup });
}

const MODEL_ERROR_REASON_PATTERN = /model|not found|unsupported/i;
const NATIVE_EXPRESSIVE_BLOCK_RE = /<(speaker|pitch|emotion|style|prosody)\b[^>]*>[^<]*<\/\1>\s*/gi;
const NATIVE_EXPRESSIVE_TAG_RE =
  /<\/?(?:speaker|pitch|emotion|style|prosody)(?:[_\s=:-][^>]*)?>\s*/gi;

/** Strips internal Gemini native-audio expressive markup (e.g. `<speaker_test>`, `<speaker>Professional</speaker>`) without removing HTML/text content. */
export function stripNativeAudioControlTags(text: string): string {
  return text.replace(NATIVE_EXPRESSIVE_BLOCK_RE, '').replace(NATIVE_EXPRESSIVE_TAG_RE, '');
}

function sanitizeWsCloseReason(reason?: string): string | undefined {
  if (!reason) {
    return undefined;
  }
  const scrubbed = reason
    .replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/(key|access_token)=[^&\s]+/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!scrubbed) {
    return undefined;
  }
  return scrubbed.slice(0, 160);
}

function mapCloseCodeToError(code: number, reason?: string): LingoAppError | null {
  if (code === 1000) {
    return null;
  }
  const safeReason = sanitizeWsCloseReason(reason);
  if (code === 1007) {
    return createAppError('LL-NET-207', {
      wsCloseCode: code,
      ...(safeReason ? { safeContext: { wsCloseReason: safeReason } } : {}),
    });
  }
  if (code === 1008) {
    if (reason && MODEL_ERROR_REASON_PATTERN.test(reason)) {
      return createAppError('LL-NET-207', {
        wsCloseCode: code,
        ...(safeReason ? { safeContext: { wsCloseReason: safeReason } } : {}),
      });
    }
    return createAppError('LL-AUTH-102', {
      wsCloseCode: code,
      ...(safeReason ? { safeContext: { wsCloseReason: safeReason } } : {}),
    });
  }
  return createAppError('LL-NET-202', { wsCloseCode: code });
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return (
    value instanceof ArrayBuffer || Object.prototype.toString.call(value) === '[object ArrayBuffer]'
  );
}

function isBlob(value: unknown): value is Blob {
  return (
    (typeof Blob !== 'undefined' && value instanceof Blob) ||
    Object.prototype.toString.call(value) === '[object Blob]'
  );
}

function decodeSyncFrame(data: string | ArrayBuffer, decoder: TextDecoder): string {
  if (typeof data === 'string') {
    return data;
  }
  return decoder.decode(data);
}

function readBlobWithFileReader(blob: Blob, decoder: TextDecoder): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (isArrayBuffer(reader.result)) {
        resolve(decoder.decode(reader.result));
      } else if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        resolve('');
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read Blob frame'));
    reader.readAsArrayBuffer(blob);
  });
}

async function decodeAsyncFrame(
  data: string | ArrayBuffer | Blob,
  decoder: TextDecoder,
): Promise<string> {
  if (typeof data === 'string') {
    return data;
  }
  if (isArrayBuffer(data)) {
    return decoder.decode(data);
  }
  if (data && typeof (data as Blob).text === 'function') {
    return await (data as Blob).text();
  }
  if (data && typeof (data as Blob).arrayBuffer === 'function') {
    const buffer = await (data as Blob).arrayBuffer();
    return decoder.decode(buffer);
  }
  if (isBlob(data)) {
    if (typeof FileReader !== 'undefined') {
      return await readBlobWithFileReader(data, decoder);
    }
    if (typeof Response !== 'undefined') {
      return await new Response(data).text();
    }
  }
  throw new Error('Unsupported WebSocket frame data type');
}

/**
 * Platform-agnostic client for the Gemini Live `BidiGenerateContent` WebSocket protocol.
 * Enforces setup gating, serialized binary/Blob frame decoding, resumption, and barge-in guards.
 */
export class LiveWsClient {
  private readonly wsFactory: WebSocketFactory;
  private readonly decoder = new TextDecoder();
  private readonly listeners = new Set<(ev: LiveClientEvent) => void>();

  private ws: LiveWsLike | null = null;
  private currentOpts: LiveSetupOptions | null = null;
  private connectionId = 0;
  private setupDone = false;
  private setupTimedOut = false;
  private closedByClient = false;
  private ignoreNextTurnCompleteAfterInterrupt = false;
  private resumptionHandle: string | null = null;
  private setupTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private inboundQueue: Promise<void> = Promise.resolve();
  private pendingAsyncFrames = 0;

  constructor(wsFactory: WebSocketFactory) {
    this.wsFactory = wsFactory;
  }

  /** Opens a new Gemini Live WebSocket connection and sends `setup` on open. */
  connect(opts: LiveSetupOptions): void {
    this.teardownActiveConnection(false);

    this.connectionId += 1;
    const connId = this.connectionId;
    this.currentOpts = opts;
    this.setupDone = false;
    this.setupTimedOut = false;
    this.closedByClient = false;
    this.ignoreNextTurnCompleteAfterInterrupt = false;
    this.inboundQueue = Promise.resolve();
    this.pendingAsyncFrames = 0;
    this.resumptionHandle = opts.resumptionHandle ?? null;

    const url = buildLiveEndpointUrl(opts);
    const ws = this.wsFactory(url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    this.setupTimeoutId = setTimeout(() => {
      if (connId !== this.connectionId || this.setupDone) {
        return;
      }
      this.setupTimedOut = true;
      this.emit({ type: 'error', error: createAppError('LL-LIVE-401') });
      this.closeTransportSafely(ws, 1000, 'setup_timeout');
    }, SETUP_TIMEOUT_MS);

    ws.onopen = () => {
      if (connId !== this.connectionId) {
        return;
      }
      ws.send(buildSetupPayload(opts));
    };

    ws.onmessage = (ev) => {
      if (connId !== this.connectionId) {
        return;
      }
      this.enqueueInboundFrame(ev.data, connId);
    };

    ws.onerror = () => {
      // Browser/native WebSocket errors do not expose safe details and are followed by `onclose`.
    };

    ws.onclose = (ev) => {
      if (connId !== this.connectionId) {
        return;
      }
      this.clearSetupTimeout();
      this.setupDone = false;
      this.ws = null;

      if (!this.closedByClient && !this.setupTimedOut) {
        const mappedError = mapCloseCodeToError(ev.code, ev.reason);
        if (mappedError) {
          this.emit({ type: 'error', error: mappedError });
        }
      }

      // Error listener may have synchronously triggered disconnect()/connect() for model fallback.
      if (connId !== this.connectionId) {
        return;
      }

      const closedEvent: LiveClientEvent =
        ev.reason !== undefined
          ? { type: 'closed', code: ev.code, reason: ev.reason }
          : { type: 'closed', code: ev.code };
      this.emit(closedEvent);
    };
  }

  /** Sends a 16kHz PCM audio chunk (Base64) via `realtimeInput.audio`. */
  sendPcm16k(base64Pcm: string): boolean {
    if (!this.canSendRealtime()) {
      return false;
    }
    this.ws!.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            mimeType: 'audio/pcm;rate=16000',
            data: base64Pcm,
          },
        },
      }),
    );
    return true;
  }

  /** Signals end of continuous mic streaming via `realtimeInput.audioStreamEnd`. */
  sendAudioStreamEnd(): boolean {
    if (!this.canSendRealtime()) {
      return false;
    }
    this.ws!.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    return true;
  }

  /** Signals manual turn start (PTT / Exam Sim / Shadowing) via `realtimeInput.activityStart`. */
  sendActivityStart(): boolean {
    if (!this.canSendRealtime()) {
      return false;
    }
    this.ws!.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
    return true;
  }

  /** Signals manual turn end (PTT / Exam Sim / Shadowing) via `realtimeInput.activityEnd`. */
  sendActivityEnd(): boolean {
    if (!this.canSendRealtime()) {
      return false;
    }
    this.ws!.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
    return true;
  }

  /**
   * Sends static turns/images via `clientContent`.
   * Guarded by setup completion, `allowClientContent`, and `isSessionIdle` (BR-20 / BR-30).
   */
  sendClientContent(
    turns: LiveClientContentTurn[],
    turnComplete = true,
    isSessionIdle = true,
  ): boolean {
    if (!this.canSendRealtime()) {
      return false;
    }
    if (this.currentOpts?.allowClientContent === false || isSessionIdle === false) {
      return false;
    }
    this.ws!.send(
      JSON.stringify({
        clientContent: {
          turns,
          turnComplete,
        },
      }),
    );
    return true;
  }

  /** Cleanly closes the active WebSocket connection without triggering reconnect errors. */
  disconnect(): void {
    this.teardownActiveConnection(true);
  }

  /** Returns the latest valid session resumption handle, or `null` if none exists. */
  getResumptionHandle(): string | null {
    return this.resumptionHandle;
  }

  /** Returns `true` once `setupComplete` has been received for the active connection. */
  isSetupComplete(): boolean {
    return this.setupDone;
  }

  /** Subscribes to `LiveClientEvent` notifications and returns an unsubscribe callback. */
  onEvent(cb: (ev: LiveClientEvent) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private canSendRealtime(): boolean {
    return this.ws !== null && this.setupDone && this.ws.readyState === WS_OPEN_READY_STATE;
  }

  private teardownActiveConnection(emitCloseViaTransport: boolean): void {
    this.clearSetupTimeout();
    this.setupDone = false;
    this.closedByClient = true;

    const activeWs = this.ws;
    if (!activeWs) {
      return;
    }

    if (!emitCloseViaTransport) {
      this.connectionId += 1;
      activeWs.onopen = null;
      activeWs.onmessage = null;
      activeWs.onclose = null;
      activeWs.onerror = null;
      this.ws = null;
    }

    this.closeTransportSafely(activeWs, 1000, 'client_disconnect');
  }

  private closeTransportSafely(ws: LiveWsLike, code: number, reason: string): void {
    if (ws.readyState === WS_CLOSING_READY_STATE || ws.readyState === WS_CLOSED_READY_STATE) {
      return;
    }
    try {
      ws.close(code, reason);
    } catch {
      // Ignore transport close exceptions during teardown
    }
  }

  private clearSetupTimeout(): void {
    if (this.setupTimeoutId !== null) {
      clearTimeout(this.setupTimeoutId);
      this.setupTimeoutId = null;
    }
  }

  private enqueueInboundFrame(data: string | ArrayBuffer | Blob, connId: number): void {
    if (this.pendingAsyncFrames === 0 && (typeof data === 'string' || isArrayBuffer(data))) {
      try {
        const text = decodeSyncFrame(data, this.decoder);
        this.handleDecodedText(text);
      } catch {
        this.emit({ type: 'error', error: createAppError('LL-LIVE-406') });
      }
      return;
    }

    // Serialize Blob (and any following frames while Blob decoding is in flight) strictly FIFO.
    this.pendingAsyncFrames += 1;
    this.inboundQueue = this.inboundQueue
      .then(async () => {
        if (connId !== this.connectionId) {
          return;
        }
        const text = await decodeAsyncFrame(data, this.decoder);
        if (connId !== this.connectionId) {
          return;
        }
        this.handleDecodedText(text);
      })
      .catch(() => {
        if (connId === this.connectionId) {
          this.emit({ type: 'error', error: createAppError('LL-LIVE-406') });
        }
      })
      .finally(() => {
        if (connId === this.connectionId) {
          this.pendingAsyncFrames = Math.max(0, this.pendingAsyncFrames - 1);
        }
      });
  }

  private handleDecodedText(rawText: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      this.emit({ type: 'error', error: createAppError('LL-LIVE-406') });
      return;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      this.emit({ type: 'error', error: createAppError('LL-LIVE-406') });
      return;
    }

    this.handleServerPayload(parsed as RawServerMessage);
  }

  private handleServerPayload(msg: RawServerMessage): void {
    if (msg.setupComplete !== undefined) {
      this.clearSetupTimeout();
      if (!this.setupDone) {
        this.setupDone = true;
        this.emit({ type: 'setup_complete' });
      }
    }

    if (msg.serverContent) {
      this.handleServerContent(msg.serverContent);
    }

    if (msg.sessionResumptionUpdate) {
      const { resumable, newHandle } = msg.sessionResumptionUpdate;
      if (resumable === true && typeof newHandle === 'string' && newHandle.length > 0) {
        this.resumptionHandle = newHandle;
        this.emit({ type: 'resumption_update', handle: newHandle });
      } else {
        this.emit({ type: 'error', error: createAppError('LL-LIVE-405') });
      }
    }

    if (msg.goAway !== undefined) {
      const timeLeftMs = parseProtoDurationMs(msg.goAway.timeLeft);
      this.emit({ type: 'go_away', timeLeftMs });
    }

    if (
      typeof msg.usageMetadata?.totalTokenCount === 'number' &&
      Number.isFinite(msg.usageMetadata.totalTokenCount)
    ) {
      const totalTokens = msg.usageMetadata.totalTokenCount;
      const tpmLimit = this.currentOpts?.tpmLimit ?? DEFAULT_TPM_LIMIT;
      const tpmWarning = totalTokens >= Math.floor(tpmLimit * TPM_WARNING_RATIO);
      this.emit({ type: 'usage_update', totalTokens, tpmWarning });
      if (totalTokens >= tpmLimit) {
        this.emit({ type: 'error', error: createAppError('LL-LIVE-404') });
      }
    }
  }

  private handleServerContent(sc: RawServerContent): void {
    if (sc.interrupted === true) {
      this.ignoreNextTurnCompleteAfterInterrupt = true;
      this.emit({ type: 'interrupted' });
    }

    const parts = sc.modelTurn?.parts;
    if (Array.isArray(parts) && parts.length > 0) {
      // A fresh non-interrupted modelTurn clears any stale guard when no delayed turnComplete arrived.
      if (sc.interrupted !== true) {
        this.ignoreNextTurnCompleteAfterInterrupt = false;
      }
      for (const part of parts) {
        const inlineData = part.inlineData;
        if (
          inlineData &&
          typeof inlineData.mimeType === 'string' &&
          inlineData.mimeType.startsWith('audio/pcm') &&
          typeof inlineData.data === 'string' &&
          inlineData.data.length > 0
        ) {
          this.emit({ type: 'audio_24k', base64Pcm: inlineData.data });
        }
      }
    }

    if (
      typeof sc.interimInputTranscription?.text === 'string' &&
      sc.interimInputTranscription.text.length > 0
    ) {
      this.emit({
        type: 'interim_input_transcript',
        text: sc.interimInputTranscription.text,
      });
    }

    if (typeof sc.inputTranscription?.text === 'string' && sc.inputTranscription.text.length > 0) {
      this.emit({
        type: 'input_transcript',
        text: sc.inputTranscription.text,
      });
    }

    if (
      typeof sc.outputTranscription?.text === 'string' &&
      sc.outputTranscription.text.length > 0
    ) {
      const cleanedOutput = stripNativeAudioControlTags(sc.outputTranscription.text);
      if (cleanedOutput.length > 0) {
        this.emit({
          type: 'output_transcript',
          text: cleanedOutput,
        });
      }
    }

    if (sc.turnComplete === true) {
      if (this.ignoreNextTurnCompleteAfterInterrupt) {
        this.ignoreNextTurnCompleteAfterInterrupt = false;
        return;
      }
      if (sc.interactionStatus === 'IN_PROGRESS' || sc.interactionStatus === 'IDLE') {
        this.emit({ type: 'turn_complete', interactionStatus: sc.interactionStatus });
      } else {
        this.emit({ type: 'turn_complete' });
      }
    }
  }

  private emit(ev: LiveClientEvent): void {
    for (const listener of [...this.listeners]) {
      listener(ev);
    }
  }
}
