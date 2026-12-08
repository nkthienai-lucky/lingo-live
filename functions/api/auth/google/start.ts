import {
  OAUTH_STATE_COOKIE_NAME,
  OAUTH_STATE_MAX_AGE_SEC,
  appendQueryParam,
  buildSetCookie,
  computePkceChallenge,
  generateRandomBase64Url,
  isGoogleOAuthConfigured,
  isSecureRequest,
  sanitizeReturnTo,
  signCookiePayload,
  type AuthEnv,
  type OAuthStatePayload,
  type PagesAuthContextLike,
} from '../../../_lib/googleAuth';

/**
 * Initiates Google OAuth 2.0 Authorization Code + PKCE flow via server-side redirect.
 * End users only click "Đăng nhập với Google" and never touch client IDs or secrets.
 */
export async function handleGoogleStartRequest(request: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(request.url);
  const origin = url.origin;
  const returnTo = sanitizeReturnTo(url.searchParams.get('returnTo'));

  if (!isGoogleOAuthConfigured(env)) {
    const dest = `${origin}${appendQueryParam(returnTo, 'auth_error', 'not_configured')}`;
    return Response.redirect(dest, 302);
  }

  const clientId = env.GOOGLE_CLIENT_ID!.trim();
  const state = generateRandomBase64Url(24);
  const codeVerifier = generateRandomBase64Url(32);
  const codeChallenge = await computePkceChallenge(codeVerifier);

  const statePayload: OAuthStatePayload = {
    state,
    codeVerifier,
    returnTo,
    exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_MAX_AGE_SEC,
  };
  const signedState = await signCookiePayload(statePayload, env);
  if (!signedState) {
    const dest = `${origin}${appendQueryParam(returnTo, 'auth_error', 'not_configured')}`;
    return Response.redirect(dest, 302);
  }

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', `${origin}/api/auth/google/callback`);
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  const headers = new Headers({
    Location: authUrl.toString(),
    'Cache-Control': 'no-store',
  });
  headers.append(
    'Set-Cookie',
    buildSetCookie(OAUTH_STATE_COOKIE_NAME, signedState, {
      maxAge: OAUTH_STATE_MAX_AGE_SEC,
      path: '/api/auth/google',
      secure: isSecureRequest(request),
    }),
  );

  return new Response(null, { status: 302, headers });
}

/** Cloudflare Pages Functions GET handler for `/api/auth/google/start`. */
export const onRequestGet = (context: PagesAuthContextLike): Promise<Response> =>
  handleGoogleStartRequest(context.request, context.env);
