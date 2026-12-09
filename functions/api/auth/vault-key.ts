import {
  deriveUserVaultSecret,
  getAuthenticatedGoogleSession,
  type AuthEnv,
  type PagesAuthContextLike,
} from '../../_lib/googleAuth';

/**
 * Returns the authenticated Google user's deterministic vault secret (`vaultKey`) used to
 * client-side encrypt/decrypt their `encryptedKeyVault` sync envelope in Cloudflare D1.
 */
export async function handleAuthVaultKeyRequest(request: Request, env: AuthEnv): Promise<Response> {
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

  const session = await getAuthenticatedGoogleSession(request, env);
  if (!session) {
    return new Response(JSON.stringify({ code: 'UNAUTHORIZED' }), {
      status: 401,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const vaultKey = await deriveUserVaultSecret(session.sub, env);
  if (!vaultKey) {
    return new Response(JSON.stringify({ code: 'VAULT_UNAVAILABLE' }), {
      status: 503,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  return new Response(JSON.stringify({ vaultKey }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      Pragma: 'no-cache',
      Vary: 'Cookie',
    },
  });
}

/** Cloudflare Pages Functions handler for `/api/auth/vault-key`. */
export const onRequest = (context: PagesAuthContextLike): Promise<Response> =>
  handleAuthVaultKeyRequest(context.request, context.env);
