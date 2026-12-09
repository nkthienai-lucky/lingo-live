export const SESSION_COOKIE_NAME = 'lingo_session';
export const OAUTH_STATE_COOKIE_NAME = 'lingo_oauth_state';
export const SESSION_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days
export const OAUTH_STATE_MAX_AGE_SEC = 10 * 60; // 10 minutes

export interface AuthEnv {
  DB?: unknown;
  SYNC_TOKEN?: string;
  ALLOWED_NATIVE_ORIGINS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  KEY_VAULT_SECRET?: string;
}

export interface PagesAuthContextLike {
  request: Request;
  env: AuthEnv;
}

export interface GoogleSessionPayload {
  sub: string;
  email: string;
  name: string;
  iat: number;
  exp: number;
}

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
  returnTo: string;
  exp: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triplet >> 18) & 63];
    out += B64_ALPHABET[(triplet >> 12) & 63];
    if (i + 1 < bytes.length) {
      out += B64_ALPHABET[(triplet >> 6) & 63];
    }
    if (i + 2 < bytes.length) {
      out += B64_ALPHABET[triplet & 63];
    }
  }
  return out;
}

export function base64UrlDecodeBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9\-_]*$/.test(input) || input.length % 4 === 1) {
    return null;
  }
  const outLen = Math.floor((input.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let outIdx = 0;
  for (let i = 0; i < input.length; i += 4) {
    const c0 = B64_ALPHABET.indexOf(input[i]!);
    const c1 = B64_ALPHABET.indexOf(input[i + 1]!);
    const c2 = i + 2 < input.length ? B64_ALPHABET.indexOf(input[i + 2]!) : 0;
    const c3 = i + 3 < input.length ? B64_ALPHABET.indexOf(input[i + 3]!) : 0;
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      return null;
    }
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[outIdx++] = (triplet >> 16) & 0xff;
    if (i + 2 < input.length) {
      out[outIdx++] = (triplet >> 8) & 0xff;
    }
    if (i + 3 < input.length) {
      out[outIdx++] = triplet & 0xff;
    }
  }
  return out;
}

export function generateRandomBase64Url(byteLength: number): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return base64UrlEncodeBytes(buf);
}

export async function computePkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(verifier));
  return base64UrlEncodeBytes(new Uint8Array(digest));
}

export function isGoogleOAuthConfigured(env: AuthEnv): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
}

function getSigningSecretMaterial(env: AuthEnv): string | null {
  const explicit = env.SESSION_SECRET?.trim();
  if (explicit) {
    return explicit;
  }
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (clientSecret) {
    return `${clientSecret}:lingo-live-session-v1`;
  }
  return null;
}

async function importHmacKey(env: AuthEnv, usage: 'sign' | 'verify'): Promise<CryptoKey | null> {
  const material = getSigningSecretMaterial(env);
  if (!material) {
    return null;
  }
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(material));
  return crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function signCookiePayload(payload: object, env: AuthEnv): Promise<string | null> {
  const key = await importHmacKey(env, 'sign');
  if (!key) {
    return null;
  }
  const payloadB64 = base64UrlEncodeBytes(textEncoder.encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadB64));
  const sigB64 = base64UrlEncodeBytes(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyCookiePayload<T>(token: string, env: AuthEnv): Promise<T | null> {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= token.length - 1 || token.indexOf('.', dotIdx + 1) !== -1) {
    return null;
  }
  const key = await importHmacKey(env, 'verify');
  if (!key) {
    return null;
  }
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  const sigBytes = base64UrlDecodeBytes(sigB64);
  if (!sigBytes) {
    return null;
  }
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    new Uint8Array(sigBytes),
    textEncoder.encode(payloadB64),
  );
  if (!valid) {
    return null;
  }
  const payloadBytes = base64UrlDecodeBytes(payloadB64);
  if (!payloadBytes) {
    return null;
  }
  try {
    return JSON.parse(textDecoder.decode(payloadBytes)) as T;
  } catch {
    return null;
  }
}

export function parseCookies(request: Request): Record<string, string> {
  const header = request.headers.get('cookie');
  if (!header) {
    return {};
  }
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) {
      continue;
    }
    const name = part.slice(0, eqIdx).trim();
    const rawValue = part.slice(eqIdx + 1).trim();
    if (!name) {
      continue;
    }
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function isSecureRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    if (url.protocol === 'https:') {
      return true;
    }
  } catch {
    // Fallback to header inspection below
  }
  return request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase() === 'https';
}

export function buildSetCookie(
  name: string,
  value: string,
  options: { maxAge: number; path: string; secure: boolean },
): string {
  const encoded = encodeURIComponent(value);
  const parts = [
    `${name}=${encoded}`,
    `Path=${options.path}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(options.maxAge))}`,
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function sanitizeReturnTo(raw: string | null): string {
  if (!raw || typeof raw !== 'string') {
    return '/';
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/';
  }
  return trimmed;
}

export function appendQueryParam(path: string, key: string, value: string): string {
  try {
    const parsed = new URL(path, 'https://placeholder.local');
    parsed.searchParams.set(key, value);
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return `/?${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
  }
}

export async function getAuthenticatedGoogleSession(
  request: Request,
  env: AuthEnv,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<GoogleSessionPayload | null> {
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return null;
  }
  const payload = await verifyCookiePayload<GoogleSessionPayload>(rawToken, env);
  if (
    !payload ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    typeof payload.email !== 'string' ||
    payload.email.length === 0 ||
    typeof payload.name !== 'string' ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec
  ) {
    return null;
  }
  return payload;
}

/**
 * Derives a deterministic 256-bit per-user passphrase for encrypting/decrypting the user's
 * Gemini API Key Vault client-side when signed in with Google (`KEY_VAULT_SECRET` -> `SESSION_SECRET` -> `GOOGLE_CLIENT_SECRET`).
 */
export async function deriveUserVaultSecret(userSub: string, env: AuthEnv): Promise<string | null> {
  const normalizedSub = userSub.trim();
  if (!normalizedSub) {
    return null;
  }
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const masterSecret =
    env.KEY_VAULT_SECRET?.trim() ||
    env.SESSION_SECRET?.trim() ||
    (clientSecret ? `${clientSecret}:lingo-live-account-vault-v1` : null);
  if (!masterSecret) {
    return null;
  }

  const keyMaterial = await crypto.subtle.digest('SHA-256', textEncoder.encode(masterSecret));
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    keyMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    textEncoder.encode(`lingo-live-vault-v1:google:${normalizedSub}`),
  );
  return base64UrlEncodeBytes(new Uint8Array(sigBuf));
}
