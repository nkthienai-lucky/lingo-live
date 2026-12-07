import { describe, expect, it, vi } from 'vitest';

interface CanaryCheckResult {
  drifted: boolean;
  totalDiscovered: number;
  missingPrimary: string[];
  missingFallback: string[];
  reportMarkdown: string;
}

interface CanaryReconcileResult {
  action: string;
  issueNumber: number | null;
}

interface CanaryModule {
  PRIMARY_GEMINI4_MODELS: string[];
  FALLBACK_MODELS: string[];
  checkModelsFromPayload(models: unknown[]): CanaryCheckResult;
  reconcileCanaryIssue(opts: {
    drifted: boolean;
    reportMarkdown: string;
    githubToken: string;
    repo: string;
    fetchFn?: typeof fetch;
  }): Promise<CanaryReconcileResult>;
  redactSecrets(text: string): string;
  runCanary(opts?: {
    apiKey?: string;
    githubToken?: string;
    repo?: string;
    strict?: boolean;
    fetchFn?: typeof fetch;
  }): Promise<CanaryCheckResult & CanaryReconcileResult & { skipped: boolean }>;
}

async function loadCanaryModule(): Promise<CanaryModule> {
  const modPath = '../../scripts/canary-models.mjs';
  return (await import(/* @vite-ignore */ modPath)) as CanaryModule;
}

describe('canary-models (TC-50)', () => {
  it('passes cleanly when all Gemini 4 primary and fallback presets exist', async () => {
    const { PRIMARY_GEMINI4_MODELS, FALLBACK_MODELS, checkModelsFromPayload } =
      await loadCanaryModule();
    const result = checkModelsFromPayload([
      ...PRIMARY_GEMINI4_MODELS.map((id) => `models/${id}`),
      ...FALLBACK_MODELS.map((id) => `models/${id}`),
    ]);
    expect(result.drifted).toBe(false);
    expect(result.missingPrimary).toEqual([]);
    expect(result.missingFallback).toEqual([]);
  });

  it('detects missing primary/fallback models and redacts any Gemini keys or tokens', async () => {
    const { checkModelsFromPayload, redactSecrets } = await loadCanaryModule();
    const check = checkModelsFromPayload(['models/gemini-4-live', 'models/gemini-3.6-flash']);
    expect(check.drifted).toBe(true);
    expect(check.missingPrimary).toEqual(['gemini-4-live-translate', 'gemini-4-hydrogen']);
    expect(check.missingFallback).toEqual(['gemini-3.8-live']);

    const sanitized = redactSecrets(
      'Failed using AIzaSyRealSecretKey123456 and AQ.Ab8SecretToken12345 and Bearer ghp_secret999 and ?key=AIzaFoo',
    );
    expect(sanitized).not.toContain('AIzaSyRealSecretKey123456');
    expect(sanitized).not.toContain('AQ.Ab8SecretToken12345');
    expect(sanitized).not.toContain('ghp_secret999');
    expect(sanitized).not.toContain('AIzaFoo');
  });

  it('enforces idempotency: creates <= 1 open canary-model-drift issue, comments on repeat, closes on recovery', async () => {
    const { runCanary, reconcileCanaryIssue } = await loadCanaryModule();
    const openIssues: Array<{ number: number; title: string; comments: string[]; state: string }> =
      [];
    let nextIssueNumber = 101;

    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const target = String(url);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (target.includes('/v1beta/models')) {
        expect(target).not.toContain('key=');
        expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('AIzaSyTEST_MOCK_KEY_CANARY');
        return new Response(
          JSON.stringify({
            models: [{ name: 'models/gemini-4-live' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (
        target.endsWith('/issues?state=open&labels=canary-model-drift&per_page=10') &&
        method === 'GET'
      ) {
        return new Response(JSON.stringify(openIssues.filter((i) => i.state === 'open')), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (target.endsWith('/issues') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const created = {
          number: nextIssueNumber++,
          title: body.title,
          comments: [],
          state: 'open',
        };
        openIssues.push(created);
        return new Response(JSON.stringify(created), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (target.includes('/comments') && method === 'POST') {
        const match = target.match(/\/issues\/(\d+)\/comments/);
        const issueNum = Number(match?.[1]);
        const targetIssue = openIssues.find((i) => i.number === issueNum);
        const body = JSON.parse(String(init?.body ?? '{}'));
        targetIssue?.comments.push(body.body);
        return new Response(JSON.stringify({ id: 1 }), { status: 201 });
      }

      if (target.match(/\/issues\/\d+$/) && method === 'PATCH') {
        const match = target.match(/\/issues\/(\d+)$/);
        const issueNum = Number(match?.[1]);
        const targetIssue = openIssues.find((i) => i.number === issueNum);
        if (targetIssue) {
          targetIssue.state = 'closed';
        }
        return new Response(JSON.stringify(targetIssue), { status: 200 });
      }

      return new Response('Not Found', { status: 404 });
    });

    // Run 1: Drift detected -> opens 1 issue
    const run1 = await runCanary({
      apiKey: 'AIzaSyTEST_MOCK_KEY_CANARY',
      githubToken: 'ghp_test_token',
      repo: 'owner/lingo-live',
      fetchFn: mockFetch as unknown as typeof fetch,
    });
    expect(run1.drifted).toBe(true);
    expect(run1.action).toBe('created');
    expect(openIssues.filter((i) => i.state === 'open')).toHaveLength(1);

    // Run 2: Drift persists -> comments on EXISTING issue (NEVER opens 2nd issue)
    const run2 = await runCanary({
      apiKey: 'AIzaSyTEST_MOCK_KEY_CANARY',
      githubToken: 'ghp_test_token',
      repo: 'owner/lingo-live',
      fetchFn: mockFetch as unknown as typeof fetch,
    });
    expect(run2.drifted).toBe(true);
    expect(run2.action).toBe('updated');
    expect(run2.issueNumber).toBe(101);
    expect(openIssues).toHaveLength(1);
    expect(openIssues[0]!.comments).toHaveLength(1);

    // Run 3: Recovery -> closes the open issue cleanly
    const run3 = await reconcileCanaryIssue({
      drifted: false,
      reportMarkdown: 'All clear',
      githubToken: 'ghp_test_token',
      repo: 'owner/lingo-live',
      fetchFn: mockFetch as unknown as typeof fetch,
    });
    expect(run3.action).toBe('closed');
    expect(openIssues[0]!.state).toBe('closed');
    expect(openIssues[0]!.comments).toHaveLength(2);
  });

  it('skips cleanly when GEMINI_CANARY_API_KEY is unset unless strict', async () => {
    const { runCanary } = await loadCanaryModule();
    const skipped = await runCanary({ apiKey: '', strict: false });
    expect(skipped.skipped).toBe(true);
    expect(skipped.drifted).toBe(false);
    await expect(runCanary({ apiKey: '', strict: true })).rejects.toThrow(/GEMINI_CANARY_API_KEY/);
  });
});
