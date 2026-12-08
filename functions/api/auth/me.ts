import {
  getAuthenticatedGoogleSession,
  isGoogleOAuthConfigured,
  type AuthEnv,
  type PagesAuthContextLike,
} from '../../_lib/googleAuth';

/**
 * Returns public Google OAuth & D1 Cloud Sync readiness + active authenticated profile.
 * Secrets (`GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `SYNC_TOKEN`) are never exposed.
 */
export async function handleAuthMeRequest(request: Request, env: AuthEnv): Promise<Response> {
  if (request.method.toUpperCase() !== 'GET') {
    return new Response(JSON.stringify({ code: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: {
        Allow: 'GET',
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const configured = isGoogleOAuthConfigured(env);
  const dbReady = Boolean(env.DB);
  const session = await getAuthenticatedGoogleSession(request, env);

  return new Response(
    JSON.stringify({
      configured,
      dbReady,
      authenticated: Boolean(session),
      user: session
        ? {
            id: `google:${session.sub}`,
            email: session.email,
            name: session.name,
          }
        : null,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    },
  );
}

/** Cloudflare Pages Functions GET handler for `/api/auth/me`. */
export const onRequestGet = (context: PagesAuthContextLike): Promise<Response> =>
  handleAuthMeRequest(context.request, context.env);
