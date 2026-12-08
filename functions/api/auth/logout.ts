import {
  SESSION_COOKIE_NAME,
  buildSetCookie,
  isSecureRequest,
  type PagesAuthContextLike,
} from '../../_lib/googleAuth';

/** Clears the `HttpOnly` Google sync session cookie on sign-out. */
export async function handleLogoutRequest(request: Request): Promise<Response> {
  if (request.method.toUpperCase() !== 'POST') {
    return new Response(JSON.stringify({ code: 'METHOD_NOT_ALLOWED' }), {
      status: 405,
      headers: {
        Allow: 'POST',
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  headers.append(
    'Set-Cookie',
    buildSetCookie(SESSION_COOKIE_NAME, '', {
      maxAge: 0,
      path: '/',
      secure: isSecureRequest(request),
    }),
  );

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}

/** Cloudflare Pages Functions POST handler for `/api/auth/logout`. */
export const onRequestPost = (context: PagesAuthContextLike): Promise<Response> =>
  handleLogoutRequest(context.request);
