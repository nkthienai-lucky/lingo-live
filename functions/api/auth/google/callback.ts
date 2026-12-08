import {
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SEC,
  appendQueryParam,
  buildSetCookie,
  isGoogleOAuthConfigured,
  isSecureRequest,
  parseCookies,
  sanitizeReturnTo,
  signCookiePayload,
  verifyCookiePayload,
  type AuthEnv,
  type GoogleSessionPayload,
  type OAuthStatePayload,
  type PagesAuthContextLike,
} from '../../../_lib/googleAuth';

function buildRedirectWithClearState(
  request: Request,
  destPath: string,
  extraSetCookies: string[] = [],
): Response {
  const url = new URL(request.url);
  const secure = isSecureRequest(request);
  const headers = new Headers({
    Location: `${url.origin}${destPath}`,
    'Cache-Control': 'no-store',
  });
  headers.append(
    'Set-Cookie',
    buildSetCookie(OAUTH_STATE_COOKIE_NAME, '', {
      maxAge: 0,
      path: '/api/auth/google',
      secure,
    }),
  );
  for (const cookie of extraSetCookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(null, { status: 302, headers });
}

/**
 * Handles Google OAuth 2.0 Authorization Code callback:
 * validates signed PKCE state cookie, exchanges code for token, fetches verified OpenID profile,
 * sets an `HttpOnly` HMAC-signed `lingo_session` cookie, and redirects back to the app.
 */
export async function handleGoogleCallbackRequest(
  request: Request,
  env: AuthEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  if (!isGoogleOAuthConfigured(env)) {
    return buildRedirectWithClearState(
      request,
      appendQueryParam('/', 'auth_error', 'not_configured'),
    );
  }

  const oauthError = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const stateParam = url.searchParams.get('state');

  const cookies = parseCookies(request);
  const rawStateCookie = cookies[OAUTH_STATE_COOKIE_NAME];
  const parsedState = rawStateCookie
    ? await verifyCookiePayload<OAuthStatePayload>(rawStateCookie, env)
    : null;
  const returnTo = sanitizeReturnTo(parsedState?.returnTo ?? null);

  if (oauthError) {
    return buildRedirectWithClearState(
      request,
      appendQueryParam(returnTo, 'auth_error', 'oauth_cancelled'),
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !parsedState ||
    parsedState.exp <= nowSec ||
    !stateParam ||
    parsedState.state !== stateParam ||
    !code
  ) {
    return buildRedirectWithClearState(
      request,
      appendQueryParam(returnTo, 'auth_error', 'oauth_state_mismatch'),
    );
  }

  const tokenParams = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID!.trim(),
    client_secret: env.GOOGLE_CLIENT_SECRET!.trim(),
    redirect_uri: `${url.origin}/api/auth/google/callback`,
    grant_type: 'authorization_code',
    code_verifier: parsedState.codeVerifier,
  });

  let accessToken = '';
  try {
    const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });
    if (!tokenRes.ok) {
      return buildRedirectWithClearState(
        request,
        appendQueryParam(returnTo, 'auth_error', 'oauth_token_exchange_failed'),
      );
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: unknown };
    if (typeof tokenJson.access_token !== 'string' || tokenJson.access_token.length === 0) {
      return buildRedirectWithClearState(
        request,
        appendQueryParam(returnTo, 'auth_error', 'oauth_token_exchange_failed'),
      );
    }
    accessToken = tokenJson.access_token;
  } catch {
    return buildRedirectWithClearState(
      request,
      appendQueryParam(returnTo, 'auth_error', 'oauth_token_exchange_failed'),
    );
  }

  let sub = '';
  let email = '';
  let displayName = '';
  try {
    const userRes = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userRes.ok) {
      return buildRedirectWithClearState(
        request,
        appendQueryParam(returnTo, 'auth_error', 'oauth_userinfo_failed'),
      );
    }
    const userJson = (await userRes.json()) as {
      sub?: unknown;
      email?: unknown;
      name?: unknown;
    };
    sub = typeof userJson.sub === 'string' ? userJson.sub.trim() : '';
    email = typeof userJson.email === 'string' ? userJson.email.trim() : '';
    displayName =
      typeof userJson.name === 'string' && userJson.name.trim().length > 0
        ? userJson.name.trim()
        : email.split('@')[0] || 'Google User';
    if (!sub || !email) {
      return buildRedirectWithClearState(
        request,
        appendQueryParam(returnTo, 'auth_error', 'oauth_userinfo_failed'),
      );
    }
  } catch {
    return buildRedirectWithClearState(
      request,
      appendQueryParam(returnTo, 'auth_error', 'oauth_userinfo_failed'),
    );
  }

  const sessionPayload: GoogleSessionPayload = {
    sub,
    email,
    name: displayName,
    iat: nowSec,
    exp: nowSec + SESSION_MAX_AGE_SEC,
  };
  const signedSession = await signCookiePayload(sessionPayload, env);
  if (!signedSession) {
    return buildRedirectWithClearState(
      request,
      appendQueryParam(returnTo, 'auth_error', 'not_configured'),
    );
  }

  const sessionCookie = buildSetCookie(SESSION_COOKIE_NAME, signedSession, {
    maxAge: SESSION_MAX_AGE_SEC,
    path: '/',
    secure: isSecureRequest(request),
  });

  return buildRedirectWithClearState(request, appendQueryParam(returnTo, 'auth', 'connected'), [
    sessionCookie,
  ]);
}

/** Cloudflare Pages Functions GET handler for `/api/auth/google/callback`. */
export const onRequestGet = (context: PagesAuthContextLike): Promise<Response> =>
  handleGoogleCallbackRequest(context.request, context.env);
