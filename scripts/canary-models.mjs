/* global AbortSignal, console, fetch, process */
import { pathToFileURL } from 'node:url';

export const PRIMARY_GEMINI4_MODELS = [
  'gemini-4-live',
  'gemini-4-live-translate',
  'gemini-4-hydrogen',
];

export const FALLBACK_MODELS = ['gemini-3.8-live', 'gemini-3.6-flash'];

export const CANARY_ISSUE_LABEL = 'canary-model-drift';

const GEMINI_LIST_MODELS_URL =
  'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000';
const GITHUB_API_BASE = 'https://api.github.com';

/** Redacts Gemini keys, tokens, and Authorization bearer strings from logs and issue bodies. */
export function redactSecrets(text) {
  return String(text)
    .replace(/AIza[A-Za-z0-9_-]{8,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/AQ\.[A-Za-z0-9._-]{8,}/g, '[REDACTED_GEMINI_TOKEN]')
    .replace(/([?&](?:key|api_key|access_token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED_TOKEN]');
}

/** Normalizes `models/<id>` -> `<id>`. */
export function normalizeModelName(rawName) {
  return String(rawName ?? '')
    .trim()
    .replace(/^models\//i, '');
}

/**
 * Evaluates returned `v1beta/models` entries against Gemini 4 primary presets
 * and automatic fallback presets (`TC-50`).
 */
export function checkModelsFromPayload(availableModelNames) {
  const available = new Set(
    (Array.isArray(availableModelNames) ? availableModelNames : []).map((entry) =>
      typeof entry === 'string' ? normalizeModelName(entry) : normalizeModelName(entry?.name),
    ),
  );

  const missingPrimary = PRIMARY_GEMINI4_MODELS.filter((id) => !available.has(id));
  const missingFallback = FALLBACK_MODELS.filter((id) => !available.has(id));
  const drifted = missingPrimary.length > 0 || missingFallback.length > 0;

  const lines = [
    `### Gemini Model Canary Report`,
    `- Checked at: ${new Date().toISOString()}`,
    `- Total models discovered: ${available.size}`,
    `- Missing Gemini 4 primary presets: ${missingPrimary.length === 0 ? 'None' : missingPrimary.join(', ')}`,
    `- Missing fallback presets: ${missingFallback.length === 0 ? 'None' : missingFallback.join(', ')}`,
  ];

  return {
    drifted,
    totalDiscovered: available.size,
    missingPrimary,
    missingFallback,
    reportMarkdown: redactSecrets(lines.join('\n')),
  };
}

/** Probes `GET /v1beta/models` with `x-goog-api-key` header (never query param) across up to 5 pages. */
export async function fetchDiscoveredModelNames({ apiKey, fetchFn = fetch }) {
  const discovered = [];
  let pageToken = '';

  for (let page = 0; page < 5; page += 1) {
    const url = pageToken
      ? `${GEMINI_LIST_MODELS_URL}&pageToken=${encodeURIComponent(pageToken)}`
      : GEMINI_LIST_MODELS_URL;
    const response = await fetchFn(url, {
      method: 'GET',
      signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(10_000) : undefined,
      headers: {
        'x-goog-api-key': apiKey,
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(
        redactSecrets(
          `Gemini v1beta/models returned HTTP ${response.status}: ${errBody.slice(0, 200)}`,
        ),
      );
    }
    const payload = await response.json();
    for (const item of Array.isArray(payload?.models) ? payload.models : []) {
      if (item?.name) {
        discovered.push(normalizeModelName(item.name));
      }
    }
    if (typeof payload?.nextPageToken === 'string' && payload.nextPageToken.trim().length > 0) {
      pageToken = payload.nextPageToken.trim();
    } else {
      break;
    }
  }

  return discovered;
}

/**
 * Ensures at most ONE open GitHub Issue labeled `canary-model-drift` exists on drift,
 * updating the existing issue on repeat drift and closing it automatically on recovery (`TC-50`).
 */
export async function reconcileCanaryIssue({
  drifted,
  reportMarkdown,
  githubToken,
  repo,
  fetchFn = fetch,
}) {
  if (!githubToken || !repo || !repo.includes('/')) {
    return { action: 'no_github_context', issueNumber: null };
  }

  const safeBody = redactSecrets(reportMarkdown);
  const headers = {
    Authorization: `Bearer ${githubToken}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'lingo-live-canary-ops',
  };

  const listUrl = `${GITHUB_API_BASE}/repos/${repo}/issues?state=open&labels=${encodeURIComponent(CANARY_ISSUE_LABEL)}&per_page=10`;
  const listRes = await fetchFn(listUrl, { method: 'GET', headers });
  if (!listRes.ok) {
    throw new Error(`GitHub list issues failed: HTTP ${listRes.status}`);
  }
  const openIssues = (await listRes.json()).filter((issue) => !issue.pull_request);
  const existing = openIssues[0] ?? null;

  if (drifted) {
    if (!existing) {
      const createRes = await fetchFn(`${GITHUB_API_BASE}/repos/${repo}/issues`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: '[Canary] Gemini 4 / Fallback Model Drift Detected',
          body: safeBody,
          labels: [CANARY_ISSUE_LABEL],
        }),
      });
      if (!createRes.ok) {
        throw new Error(`GitHub create issue failed: HTTP ${createRes.status}`);
      }
      const created = await createRes.json();
      return { action: 'created', issueNumber: created.number ?? null };
    }

    const commentRes = await fetchFn(
      `${GITHUB_API_BASE}/repos/${repo}/issues/${existing.number}/comments`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ body: safeBody }),
      },
    );
    if (!commentRes.ok) {
      throw new Error(`GitHub update comment failed: HTTP ${commentRes.status}`);
    }
    return { action: 'updated', issueNumber: existing.number };
  }

  if (openIssues.length > 0) {
    let closedNumber = null;
    for (const issue of openIssues) {
      const recoverRes = await fetchFn(
        `${GITHUB_API_BASE}/repos/${repo}/issues/${issue.number}/comments`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            body: `Recovered cleanly — all Gemini 4 primary & fallback presets are present.\n\n${safeBody}`,
          }),
        },
      );
      if (!recoverRes.ok) {
        throw new Error(`GitHub recovery comment failed: HTTP ${recoverRes.status}`);
      }
      const closeRes = await fetchFn(`${GITHUB_API_BASE}/repos/${repo}/issues/${issue.number}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ state: 'closed' }),
      });
      if (!closeRes.ok) {
        throw new Error(`GitHub close issue failed: HTTP ${closeRes.status}`);
      }
      closedNumber = closedNumber ?? issue.number;
    }
    return { action: 'closed', issueNumber: closedNumber };
  }

  return { action: 'noop', issueNumber: null };
}

/** Runs end-to-end canary probe + optional GitHub issue reconciliation. */
export async function runCanary({
  apiKey = process.env.GEMINI_CANARY_API_KEY ?? '',
  githubToken = process.env.GITHUB_TOKEN ?? '',
  repo = process.env.GITHUB_REPOSITORY ?? '',
  strict = process.argv.includes('--strict'),
  fetchFn = fetch,
} = {}) {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    const message = '[canary-models] Skipped: GEMINI_CANARY_API_KEY is not configured.';
    if (strict) {
      throw new Error(message);
    }
    return { skipped: true, drifted: false, action: 'skipped', reportMarkdown: message };
  }

  const names = await fetchDiscoveredModelNames({ apiKey: trimmedKey, fetchFn });
  const check = checkModelsFromPayload(names);
  const issueResult = await reconcileCanaryIssue({
    drifted: check.drifted,
    reportMarkdown: check.reportMarkdown,
    githubToken,
    repo,
    fetchFn,
  });

  return {
    skipped: false,
    ...check,
    ...issueResult,
  };
}

const isCli =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  runCanary()
    .then((summary) => {
      console.log(redactSecrets(summary.reportMarkdown));
      if (summary.drifted) {
        console.warn(`[canary-models] Drift detected (action=${summary.action}).`);
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error(
        `[canary-models] FAILED: ${redactSecrets(err instanceof Error ? err.message : String(err))}`,
      );
      process.exitCode = 1;
    });
}
