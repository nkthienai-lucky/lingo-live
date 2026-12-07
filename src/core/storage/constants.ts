export const PACK_PATH_RE = /^\/packs\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/;
export const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const BUILTIN_LANGUAGE_CODES = new Set(['en', 'zh', 'ja', 'ko']);

/** Validates that a pack or asset path starts with `/packs/` and contains no traversal segments or whitespace. */
export function isSafePackAssetPath(rawPath: string): boolean {
  if (!PACK_PATH_RE.test(rawPath)) {
    return false;
  }
  const segments = rawPath.split('/');
  return !segments.some((segment) => segment === '.' || segment === '..');
}

/** Returns `true` when running in Vite dev or Vitest/Node test mode (allowing local HTTP loopbacks). */
export function isDevOrTestRuntime(): boolean {
  const metaEnv = (import.meta as { env?: { DEV?: boolean; MODE?: string } } | undefined)?.env;
  if (metaEnv?.DEV || metaEnv?.MODE === 'test') {
    return true;
  }
  const maybeProcess = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process;
  return maybeProcess?.env?.NODE_ENV === 'test';
}

/**
 * Validates `syncEndpointUrl`: permits only relative `/api/...` paths or `https://...` URLs
 * (plus `http://localhost` / `http://127.0.0.1` only in dev/test).
 */
export function isValidSyncEndpointUrl(
  rawUrl: string,
  allowLoopbackHttp: boolean = isDevOrTestRuntime(),
): boolean {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('\\') || /[?#]/.test(trimmed)) {
      return false;
    }
    if (!trimmed.startsWith('/api/')) {
      return false;
    }
    const segments = trimmed.split('/');
    return !segments.some((segment) => segment === '.' || segment === '..');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return false;
  }
  if (parsed.protocol === 'https:') {
    return parsed.hostname.length > 0;
  }
  if (parsed.protocol === 'http:' && allowLoopbackHttp) {
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]'
    );
  }
  return false;
}
