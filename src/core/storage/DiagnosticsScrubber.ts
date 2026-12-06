import type { LingoErrorCode } from '../errors/AppError';

export type DiagnosticLogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export interface DiagnosticEvent {
  timestamp: number;
  fromState?: string;
  toState?: string;
  httpStatus?: number;
  wsCloseCode?: number;
  errorCode?: LingoErrorCode;
  estimatedTpm?: number;
  detail?: string;
}

export interface DiagnosticBundleMeta {
  appVersion: string;
  platform: string;
  userAgent: string;
  sampleRate: number | null;
  isSecureContext: boolean;
}

export interface RingLoggerOptions {
  isProduction?: boolean;
}

const QUERY_PARAM_SECRET_RE = /(^|[?&\s"'(:,])((?:key|access_token)=)[^&\s"']+/g;
const BEARER_TOKEN_RE = /(Bearer\s+)[^\s"']+/gi;
const GOOGLE_API_KEY_RE = /(?:AIza[0-9A-Za-z\-_]{20,}|AQ\.[0-9A-Za-z\-_.]{20,})/g;
const SENSITIVE_FIELD_RE =
  /^(?:api_?key|raw_?api_?key|x-goog-api-key|encrypted_?api_?keys|wrapping_?key|sync_?token|passphrase|sync_?passphrase|transcript|audio_?blobs|authorization|response_?body|mistakes|phrasebook)$/i;
const UNSCRUBBED_SECRET_RE =
  /(?:AIza[0-9A-Za-z\-_]{20,}|AQ\.[0-9A-Za-z\-_.]{20,}|(?:^|[?&\s"'(:,])(?:key|access_token)=(?!\[REDACTED\])[^&\s"']+)/;
const UNSCRUBBED_BEARER_RE = /Bearer\s+(?!\[REDACTED_TOKEN\])[^\s"']+/i;

/**
 * Redacts query secrets (`key=`, `access_token=`), `Bearer` tokens, and Google (`AIza...`, `AQ....`) keys.
 */
export function scrubSecrets(input: string): string {
  return input
    .replace(QUERY_PARAM_SECRET_RE, '$1$2[REDACTED]')
    .replace(BEARER_TOKEN_RE, '$1[REDACTED_TOKEN]')
    .replace(GOOGLE_API_KEY_RE, '[REDACTED_API_KEY]');
}

function scrubValue<T>(value: T, seen: WeakSet<object>): T {
  if (typeof value === 'string') {
    return scrubSecrets(value) as T;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime()) as T;
  }
  if (seen.has(value)) {
    return '[CIRCULAR]' as T;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => scrubValue(item, seen)) as T;
  }

  const output: Record<string, unknown> = {};
  if (value instanceof Error) {
    output.name = scrubSecrets(value.name);
    output.message = scrubSecrets(value.message);
    if (typeof value.stack === 'string') {
      output.stack = scrubSecrets(value.stack);
    }
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_FIELD_RE.test(key)) {
      output[key] = '[REDACTED]';
    } else {
      output[key] = scrubValue(entry, seen);
    }
  }
  return output as T;
}

/**
 * Deeply redacts sensitive keys (`apiKey`, `syncToken`, `SYNC_TOKEN`, `passphrase`, `transcript`,
 * `audioBlobs`, `authorization`, `responseBody`) and runs `scrubSecrets()` on every string leaf.
 */
export function scrubObject<T>(value: T): T {
  return scrubValue(value, new WeakSet<object>());
}

function detectProductionEnv(): boolean {
  const meta = import.meta as { env?: { PROD?: boolean } } | undefined;
  return Boolean(meta?.env?.PROD);
}

const MAX_DIAGNOSTIC_EVENTS = 50;

/**
 * Builds a scrubbed, self-verified JSON diagnostics bundle (`TC-40`) from up to 50 events.
 */
export function buildRedactedDiagnostics(
  events: DiagnosticEvent[],
  meta: DiagnosticBundleMeta,
): string {
  const bundle = {
    exportedAt: new Date().toISOString(),
    meta: scrubObject(meta),
    events: events.slice(-MAX_DIAGNOSTIC_EVENTS).map((event) => scrubObject(event)),
  };
  const serialized = scrubSecrets(JSON.stringify(bundle, null, 2));
  if (UNSCRUBBED_SECRET_RE.test(serialized) || UNSCRUBBED_BEARER_RE.test(serialized)) {
    throw new Error('Diagnostic bundle failed secret redaction self-check.');
  }
  return serialized;
}

/**
 * In-memory circular buffer (max 50 events by default) that strips secrets on every push
 * and self-verifies redacted JSON output on export.
 */
export class RingLogger {
  private readonly maxEvents: number;
  private readonly isProduction: boolean;
  private readonly events: DiagnosticEvent[] = [];

  constructor(maxEvents = MAX_DIAGNOSTIC_EVENTS, options: RingLoggerOptions = {}) {
    this.maxEvents = Math.max(0, maxEvents);
    this.isProduction = options.isProduction ?? detectProductionEnv();
  }

  push(level: DiagnosticLogLevel, event: Omit<DiagnosticEvent, 'timestamp'>): void {
    if (this.isProduction && level === 'DEBUG') {
      return;
    }
    if (this.maxEvents === 0) {
      return;
    }

    const scrubbedEvent = scrubObject(event);
    const entry: DiagnosticEvent = {
      ...scrubbedEvent,
      timestamp: Date.now(),
    };

    this.events.push(entry);
    if (this.events.length > this.maxEvents) {
      this.events.shift();
    }
  }

  getEvents(): DiagnosticEvent[] {
    return this.events.map((event) => scrubObject(event));
  }

  exportDiagnosticBundle(meta: DiagnosticBundleMeta): string {
    return buildRedactedDiagnostics(this.events, meta);
  }
}
