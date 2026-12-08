import { bytesToBase64, encodePcm16kToWav } from '../audio/wavEncoder';
import { createAppError, LingoAppError } from '../errors/AppError';

export const MAX_AUDIO_BASE64_BYTES = 5_500_000;
export const MAX_SINGLE_CLIP_RAW_WAV_BYTES = 4_125_000;

const WAV_HEADER_BYTES = 44;
const MAX_SINGLE_CLIP_PCM_BYTES = MAX_SINGLE_CLIP_RAW_WAV_BYTES - WAV_HEADER_BYTES; // 4_124_956
const MAX_SINGLE_CLIP_PCM_SAMPLES = Math.floor(MAX_SINGLE_CLIP_PCM_BYTES / 2); // 2_062_478
const MAX_EVAL_CLIPS = 5;

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';
const DISCOVER_TIMEOUT_MS = 8_000;
const EVALUATE_TIMEOUT_MS = 45_000;
const DEFAULT_RETRY_DELAY_MS = 1_500;

export interface DiscoveredModels {
  liveModels: string[];
  evalModels: string[];
  translateModels: string[];
  decisionModels?: string[];
  recommendedLiveModel: string | null;
  recommendedEvalModel: string | null;
  recommendedTranslateModel: string | null;
  recommendedDecisionModel?: string | null;
}

export const DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL = 'gemini-4-hydrogen';

export function isGemini4Model(modelId: string): boolean {
  return /^gemini-4\b/i.test(normalizeModelId(modelId));
}

const FALLBACK_ELIGIBLE_CODES = new Set([
  'LL-NET-204',
  'LL-NET-206',
  'LL-NET-207',
  'LL-EVAL-503',
  'LL-EVAL-506',
]);

export function isFallbackEligibleModelError(
  err: unknown,
  options?: { fallbackOnTimeout?: boolean },
): boolean {
  if (!(err instanceof LingoAppError) || !FALLBACK_ELIGIBLE_CODES.has(err.code)) {
    return false;
  }
  if (err.code === 'LL-EVAL-506' && err.safeContext?.reason === 'aborted') {
    return false;
  }
  if (err.code === 'LL-EVAL-506' && err.safeContext?.reason === 'timeout') {
    return Boolean(options?.fallbackOnTimeout);
  }
  return true;
}

/**
 * Builds ordered deduplicated model candidates keeping `primaryModel` first, then remaining Gemini 4
 * models in discovered order, then older fallback models, then an optional last-resort default.
 */
export function resolveModelFallbackCandidates(
  primaryModel: string | undefined,
  discoveredModels: ReadonlyArray<string>,
  maxCandidates = 3,
  fallbackDefault?: string,
): string[] {
  const seen = new Set<string>();
  const gemini4Queue: string[] = [];
  const olderQueue: string[] = [];

  const pushOrdered = (raw: string | undefined, toFrontPrimary = false) => {
    const clean = raw ? normalizeModelId(raw) : '';
    if (!clean || seen.has(clean)) {
      return;
    }
    seen.add(clean);
    if (toFrontPrimary) {
      gemini4Queue.unshift(clean);
      return;
    }
    if (isGemini4Model(clean)) {
      gemini4Queue.push(clean);
    } else {
      olderQueue.push(clean);
    }
  };

  const primaryClean = primaryModel ? normalizeModelId(primaryModel) : '';
  for (const model of discoveredModels) {
    const clean = normalizeModelId(model);
    if (clean && clean !== primaryClean) {
      pushOrdered(clean);
    }
  }

  const ordered: string[] = [];
  if (primaryClean) {
    ordered.push(primaryClean);
  }
  for (const m of gemini4Queue) {
    if (!ordered.includes(m)) ordered.push(m);
  }
  for (const m of olderQueue) {
    if (!ordered.includes(m)) ordered.push(m);
  }
  const fallbackClean = fallbackDefault ? normalizeModelId(fallbackDefault) : '';
  if (fallbackClean && !ordered.includes(fallbackClean)) {
    ordered.push(fallbackClean);
  }

  return ordered.slice(0, Math.max(1, maxCandidates));
}

/**
 * Tries candidate models sequentially when model/availability errors occur (`404`/`429`/`503`/timeout),
 * while immediately rethrowing auth (`LL-AUTH-*`) or schema/validation failures.
 */
export async function runWithEvalModelFallback<T>(
  candidates: ReadonlyArray<string>,
  attempt: (modelId: string) => Promise<T>,
  options?: { fallbackOnTimeout?: boolean },
): Promise<{ result: T; modelUsed: string; fallbackAttempted: boolean }> {
  const usable = candidates.map((m) => normalizeModelId(m)).filter((m) => m.length > 0);
  if (usable.length === 0) {
    throw createAppError('LL-NET-207');
  }

  let lastErr: unknown;
  for (let i = 0; i < usable.length; i += 1) {
    const modelId = usable[i];
    try {
      const result = await attempt(modelId);
      return {
        result,
        modelUsed: modelId,
        fallbackAttempted: i > 0,
      };
    } catch (err) {
      lastErr = err;
      if (!isFallbackEligibleModelError(err, options) || i === usable.length - 1) {
        throw err;
      }
    }
  }

  throw lastErr;
}

export interface TurnAudioInput {
  turnId: string;
  pcm16k: Int16Array;
  partId?: string;
  roundIndex?: 1 | 2 | 3;
}

export interface SelectedAudioClip {
  turnId: string;
  wavBase64: string;
  wasTrimmed: boolean;
}

export interface GeminiRestClientOptions {
  retryDelayMs?: number;
  baseUrl?: string;
}

interface RawGeminiModelEntry {
  name?: string;
  supportedGenerationMethods?: string[];
}

interface RawListModelsResponse {
  models?: RawGeminiModelEntry[];
  nextPageToken?: string;
}

interface RawGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
  }>;
}

interface IndexedTurn {
  index: number;
  turn: TurnAudioInput;
}

function estimateWavBase64Bytes(pcmSampleCount: number): number {
  const wavBytes = WAV_HEADER_BYTES + pcmSampleCount * 2;
  return Math.ceil(wavBytes / 3) * 4;
}

function maxPcmSamplesForBase64Budget(maxBase64Bytes: number): number {
  const maxWavBytes = Math.floor(maxBase64Bytes / 4) * 3;
  const maxPcmBytes = Math.max(0, maxWavBytes - WAV_HEADER_BYTES);
  return Math.min(MAX_SINGLE_CLIP_PCM_SAMPLES, Math.floor(maxPcmBytes / 2));
}

function trimPcmToThreeWindows(
  pcm: Int16Array,
  maxSamples: number = MAX_SINGLE_CLIP_PCM_SAMPLES,
): { pcm: Int16Array; wasTrimmed: boolean } {
  if (pcm.length <= maxSamples) {
    return { pcm, wasTrimmed: false };
  }

  const baseWindowSamples = Math.floor(maxSamples / 3);
  const remainder = maxSamples % 3;
  const startLen = baseWindowSamples + (remainder > 0 ? 1 : 0);
  const midLen = baseWindowSamples + (remainder > 1 ? 1 : 0);
  const endLen = baseWindowSamples;

  const midOffset = Math.floor((pcm.length - midLen) / 2);

  const trimmed = new Int16Array(maxSamples);
  trimmed.set(pcm.subarray(0, startLen), 0);
  trimmed.set(pcm.subarray(midOffset, midOffset + midLen), startLen);
  trimmed.set(pcm.subarray(pcm.length - endLen), startLen + midLen);

  return { pcm: trimmed, wasTrimmed: true };
}

function allocateLeaderBase64Budgets(
  leaders: IndexedTurn[],
  totalBudget: number,
): Map<number, number> {
  const budgets = new Map<number, number>();
  if (leaders.length <= 1) {
    return budgets;
  }
  const sortedAsc = [...leaders].sort((a, b) => a.turn.pcm16k.length - b.turn.pcm16k.length);
  let remainingBudget = totalBudget;
  for (let i = 0; i < sortedAsc.length; i += 1) {
    const item = sortedAsc[i];
    const remainingSlots = sortedAsc.length - i;
    const fairShare = Math.floor(remainingBudget / remainingSlots);
    const estimatedBytes = estimateWavBase64Bytes(item.turn.pcm16k.length);
    const allocated = Math.min(estimatedBytes, fairShare);
    budgets.set(item.index, allocated);
    remainingBudget -= allocated;
  }
  return budgets;
}

export interface SelectEvaluatorClipsOptions {
  maxClips?: number;
  preferLatestPerPart?: boolean;
}

/**
 * Selects up to `maxClips` (default 5; 8 for `pronunciation`) representative user turn clips
 * (stratified by exam/sentence `partId` or `roundIndex` when present) and trims oversized clips
 * into 3 equal start/mid/end windows so total Base64 stays <= 5.5 MB.
 */
export function selectAndTrimEvaluatorClips(
  turns: TurnAudioInput[],
  options?: number | SelectEvaluatorClipsOptions,
): {
  clips: SelectedAudioClip[];
  warningCode?: 'LL-EVAL-501';
} {
  const rawMax = typeof options === 'number' ? options : (options?.maxClips ?? MAX_EVAL_CLIPS);
  const effectiveMaxClips = Math.max(1, Math.floor(rawMax));
  const preferLatestPerPart =
    typeof options === 'object' && options !== null && options.preferLatestPerPart !== undefined
      ? options.preferLatestPerPart
      : effectiveMaxClips > MAX_EVAL_CLIPS;

  const nonEmpty: IndexedTurn[] = [];
  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    if (turn.pcm16k.length > 0) {
      nonEmpty.push({ index: i, turn });
    }
  }

  if (nonEmpty.length === 0) {
    return { clips: [] };
  }

  // Stratify across exam parts, 4-3-2 rounds, or pronunciation sentences
  const selectedByPart = new Map<string, IndexedTurn>();
  for (const item of nonEmpty) {
    const partId =
      item.turn.partId ??
      (item.turn.roundIndex !== undefined ? `round-${item.turn.roundIndex}` : undefined);
    if (!partId) {
      continue;
    }
    const current = selectedByPart.get(partId);
    const shouldReplace = preferLatestPerPart
      ? !current || item.index > current.index
      : !current || item.turn.pcm16k.length > current.turn.pcm16k.length;
    if (shouldReplace) {
      selectedByPart.set(partId, item);
    }
  }

  const partLeaders = Array.from(selectedByPart.values())
    .sort((a, b) =>
      preferLatestPerPart ? b.index - a.index : b.turn.pcm16k.length - a.turn.pcm16k.length,
    )
    .slice(0, effectiveMaxClips);
  const leaderBudgets = allocateLeaderBase64Budgets(partLeaders, MAX_AUDIO_BASE64_BYTES);

  const prioritized: IndexedTurn[] = [];
  const chosenIndices = new Set<number>();

  for (const leader of partLeaders) {
    prioritized.push(leader);
    chosenIndices.add(leader.index);
  }

  const remainingSorted = nonEmpty
    .filter((item) => {
      if (chosenIndices.has(item.index)) {
        return false;
      }
      if (preferLatestPerPart && item.turn.partId && selectedByPart.has(item.turn.partId)) {
        return false;
      }
      return true;
    })
    .sort((a, b) =>
      preferLatestPerPart ? b.index - a.index : b.turn.pcm16k.length - a.turn.pcm16k.length,
    );

  for (const item of remainingSorted) {
    if (prioritized.length >= effectiveMaxClips) {
      break;
    }
    prioritized.push(item);
    chosenIndices.add(item.index);
  }

  let totalBase64Bytes = 0;
  let budgetAdjusted = false;
  const accepted: Array<{ index: number; clip: SelectedAudioClip }> = [];

  for (const item of prioritized) {
    const leaderBudget = leaderBudgets.get(item.index);
    const maxSamples =
      leaderBudget !== undefined
        ? maxPcmSamplesForBase64Budget(leaderBudget)
        : MAX_SINGLE_CLIP_PCM_SAMPLES;
    const { pcm, wasTrimmed } = trimPcmToThreeWindows(item.turn.pcm16k, maxSamples);
    if (wasTrimmed) {
      budgetAdjusted = true;
    }

    const wavBytes = encodePcm16kToWav(pcm);
    const wavBase64 = bytesToBase64(wavBytes);

    if (totalBase64Bytes + wavBase64.length > MAX_AUDIO_BASE64_BYTES) {
      budgetAdjusted = true;
      continue;
    }

    totalBase64Bytes += wavBase64.length;
    accepted.push({
      index: item.index,
      clip: {
        turnId: item.turn.turnId,
        wavBase64,
        wasTrimmed,
      },
    });
  }

  accepted.sort((a, b) => a.index - b.index);

  return {
    clips: accepted.map((entry) => entry.clip),
    ...(budgetAdjusted ? { warningCode: 'LL-EVAL-501' as const } : {}),
  };
}

function normalizeModelId(rawName: string): string {
  return rawName.trim().replace(/^models\//, '');
}

const NON_EVAL_MODEL_RE =
  /(?:-tts\b|-image\b|\blyria\b|\brobotics\b|computer-use|deep-research|nano-banana|antigravity|customtools|transcribe|^gemma-|^genie-|-embedding\b|-decision\b|-live\b|native-audio|audio-dialog|-thinking\b|\baqa\b)/i;
const EXCLUDED_LIVE_MODEL_RE = /(?:\brobotics\b|\btranscribe\b)/i;

function scoreLiveModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (/translate/i.test(lower)) {
    return 50;
  }
  if (lower === 'gemini-4-live') {
    return 0;
  }
  if (/^gemini-4.*live/.test(lower) && !lower.includes('thinking')) {
    return 1;
  }
  if (/^gemini-4.*live/.test(lower)) {
    return 2;
  }
  if (/^gemini-4\b/.test(lower)) {
    return 3;
  }
  if (lower === 'gemini-3.8-live') {
    return 10;
  }
  if (/^gemini-3\.8.*live/.test(lower) && !lower.includes('thinking')) {
    return 11;
  }
  if (lower === 'gemini-3.8-live-extended-thinking') {
    return 14;
  }
  if (lower.includes('thinking')) {
    return 15;
  }
  if (lower === 'gemini-3.1-flash-live-preview') {
    return 17;
  }
  if (lower.includes('flash-live')) {
    return 18;
  }
  if (lower.includes('native-audio')) {
    return 20;
  }
  return 30;
}

function scoreDecisionModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (lower === 'gemini-decision-1') {
    return 0;
  }
  if (/^gemini-decision/.test(lower)) {
    return 1;
  }
  return 10;
}

function scoreTranslateModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (lower === 'gemini-4-live-translate') {
    return 0;
  }
  if (/^gemini-4.*translate/.test(lower)) {
    return 1;
  }
  if (/^gemini-3\.8.*translate/.test(lower)) {
    return 10;
  }
  if (/^gemini-3\.5.*translate/.test(lower)) {
    return 11;
  }
  return 20;
}

function pickRecommendedLiveModel(liveModels: string[], customLiveModelId?: string): string | null {
  const custom = customLiveModelId ? normalizeModelId(customLiveModelId) : '';
  if (custom) {
    return custom;
  }
  if (liveModels.length === 0) {
    return null;
  }
  const ranked = [...liveModels].sort(
    (a, b) => scoreLiveModel(a) - scoreLiveModel(b) || a.localeCompare(b),
  );
  return ranked[0];
}

function scoreEvalModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (!lower.startsWith('gemini-')) {
    return 50;
  }
  if (NON_EVAL_MODEL_RE.test(lower)) {
    return 45;
  }
  // Primary Tier: Gemini 4 REST models
  if (/^gemini-4(?:\.\d+)?-flash(?:-preview)?$/.test(lower)) {
    return 0;
  }
  if (lower === 'gemini-4-hydrogen') {
    return 1;
  }
  if (/^gemini-4(?:\.\d+)?-(?:flash-lite|hydrogen-lite)$/.test(lower)) {
    return 2;
  }
  if (lower === 'gemini-4-neon') {
    return 3;
  }
  if (lower === 'gemini-4-carbon') {
    return 4;
  }
  if (/^gemini-4(?:\.\d+)?-pro/.test(lower)) {
    return 5;
  }
  if (lower === 'gemini-4-argon') {
    // Deprecated on new Gemini API keys (HTTP 404); keep only below older fallbacks
    return 28;
  }
  if (/^gemini-4\b/.test(lower)) {
    return 6;
  }
  // Fallback Tier: Older Gemini versions (3.8 -> 3.6 -> 3.5 -> 3.x -> 2.5)
  if (lower === 'gemini-3.8-flash') {
    return 9;
  }
  if (lower === 'gemini-3.6-flash') {
    return 10;
  }
  if (lower === 'gemini-3.5-flash') {
    return 11;
  }
  if (lower === 'gemini-3-flash-preview') {
    return 12;
  }
  if (lower === 'gemini-3.5-flash-lite') {
    return 13;
  }
  if (lower.includes('-latest')) {
    return lower.includes('flash') ? 16 : 25;
  }
  if (lower.includes('flash') && !lower.includes('lite')) {
    return lower === 'gemini-2.5-flash' ? 14 : 15;
  }
  if (lower.includes('flash')) {
    return 15;
  }
  if (lower.includes('pro')) {
    return 22;
  }
  return 30;
}

function pickRecommendedEvalModel(evalModels: string[]): string | null {
  if (evalModels.length === 0) {
    return null;
  }
  const ranked = [...evalModels].sort(
    (a, b) => scoreEvalModel(a) - scoreEvalModel(b) || a.localeCompare(b),
  );
  return ranked[0];
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function stripJsonCodeFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

/**
 * Platform-agnostic Gemini REST v1beta client enforcing x-goog-api-key header auth,
 * model discovery pagination, strict timeouts, 503 single-retry, and LL-* error mapping.
 */
export class GeminiRestClient {
  private readonly fetchFn: typeof fetch;
  private readonly retryDelayMs: number;
  private readonly baseUrl: string;

  constructor(
    fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
    options: GeminiRestClientOptions = {},
  ) {
    this.fetchFn = fetchFn;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<Response> {
    if (externalSignal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    const onExternalAbort = () => {
      controller.abort();
    };
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      return await this.fetchFn(url, {
        ...init,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  private mapDiscoveryErrorStatus(status: number): LingoAppError {
    if (status === 401 || status === 403) {
      return createAppError('LL-AUTH-102', { httpStatus: status });
    }
    if (status === 429) {
      return createAppError('LL-NET-205', { httpStatus: status });
    }
    if (status === 400 || status === 404) {
      return createAppError('LL-NET-207', { httpStatus: status });
    }
    if (status === 503 || status >= 500) {
      return createAppError('LL-NET-206', { httpStatus: status });
    }
    return createAppError('LL-NET-201', { httpStatus: status });
  }

  private mapEvaluateErrorStatus(status: number, hasClips: boolean): LingoAppError {
    if (status === 401 || status === 403) {
      return createAppError('LL-AUTH-102', { httpStatus: status });
    }
    if (status === 429) {
      return createAppError('LL-EVAL-503', { httpStatus: status });
    }
    if (status === 400 && hasClips) {
      return createAppError('LL-EVAL-504', { httpStatus: status });
    }
    if (status === 400 || status === 404) {
      return createAppError('LL-NET-207', { httpStatus: status });
    }
    return createAppError('LL-EVAL-506', { httpStatus: status });
  }

  /**
   * Queries GET /v1beta/models?pageSize=1000 via x-goog-api-key header, follows nextPageToken,
   * and partitions models into Live, Translate, and Evaluator lists.
   */
  async discoverModels(
    apiKey: string,
    opts?: { customLiveModelId?: string },
  ): Promise<DiscoveredModels> {
    if (!apiKey.trim()) {
      throw createAppError('LL-AUTH-101');
    }

    const liveSet = new Set<string>();
    const translateSet = new Set<string>();
    const evalSet = new Set<string>();
    const decisionSet = new Set<string>();
    const seenTokens = new Set<string>();
    let pageToken: string | undefined;

    do {
      const url = pageToken
        ? `${this.baseUrl}/v1beta/models?pageSize=1000&pageToken=${encodeURIComponent(pageToken)}`
        : `${this.baseUrl}/v1beta/models?pageSize=1000`;

      let response: Response;
      try {
        response = await this.fetchWithTimeout(
          url,
          {
            method: 'GET',
            headers: {
              'x-goog-api-key': apiKey,
            },
          },
          DISCOVER_TIMEOUT_MS,
        );
      } catch (err) {
        if (isAbortError(err)) {
          throw createAppError('LL-NET-204', {
            safeContext: { operation: 'discoverModels', timeoutMs: DISCOVER_TIMEOUT_MS },
          });
        }
        throw createAppError('LL-NET-201', {
          safeContext: { operation: 'discoverModels' },
        });
      }

      if (!response.ok) {
        throw this.mapDiscoveryErrorStatus(response.status);
      }

      let payload: RawListModelsResponse;
      try {
        payload = (await response.json()) as RawListModelsResponse;
      } catch {
        throw createAppError('LL-NET-206', {
          safeContext: { operation: 'discoverModels', reason: 'invalid_json' },
        });
      }

      const entries = Array.isArray(payload.models) ? payload.models : [];
      for (const entry of entries) {
        if (!entry.name) {
          continue;
        }
        const modelId = normalizeModelId(entry.name);
        if (!modelId) {
          continue;
        }
        const methods = Array.isArray(entry.supportedGenerationMethods)
          ? entry.supportedGenerationMethods
          : [];

        if (methods.includes('bidiGenerateContent') && !EXCLUDED_LIVE_MODEL_RE.test(modelId)) {
          if (/translate/i.test(modelId)) {
            translateSet.add(modelId);
          } else {
            liveSet.add(modelId);
          }
        }
        if (methods.includes('generateContent') && !NON_EVAL_MODEL_RE.test(modelId)) {
          evalSet.add(modelId);
        }
        if (methods.includes('createDecision')) {
          decisionSet.add(modelId);
        }
      }

      const nextToken = payload.nextPageToken?.trim();
      if (nextToken && !seenTokens.has(nextToken)) {
        seenTokens.add(nextToken);
        pageToken = nextToken;
      } else {
        pageToken = undefined;
      }
    } while (pageToken);

    const customLive = opts?.customLiveModelId ? normalizeModelId(opts.customLiveModelId) : '';
    if (customLive) {
      liveSet.add(customLive);
    }

    const liveModels = Array.from(liveSet).sort(
      (a, b) => scoreLiveModel(a) - scoreLiveModel(b) || a.localeCompare(b),
    );
    const evalModels = Array.from(evalSet).sort(
      (a, b) => scoreEvalModel(a) - scoreEvalModel(b) || a.localeCompare(b),
    );
    const translateModels = Array.from(translateSet).sort(
      (a, b) => scoreTranslateModel(a) - scoreTranslateModel(b) || a.localeCompare(b),
    );
    const decisionModels = Array.from(decisionSet).sort(
      (a, b) => scoreDecisionModel(a) - scoreDecisionModel(b) || a.localeCompare(b),
    );

    return {
      liveModels,
      evalModels,
      translateModels,
      decisionModels,
      recommendedLiveModel: pickRecommendedLiveModel(liveModels, customLive),
      recommendedEvalModel: pickRecommendedEvalModel(evalModels),
      recommendedTranslateModel: translateModels[0] ?? null,
      recommendedDecisionModel: decisionModels[0] ?? null,
    };
  }

  /**
   * Calls POST /v1beta/models/{modelId}:generateContent with JSON schema output and optional
   * inline WAV clips, retrying HTTP 503 once before mapping failures to canonical LL-EVAL-* errors.
   */
  async evaluateJson<T>(params: {
    apiKey: string;
    modelId: string;
    promptText: string;
    responseSchema: Record<string, unknown>;
    clips?: SelectedAudioClip[];
    timeoutMs?: number;
    retryOnTimeout?: boolean;
    signal?: AbortSignal;
    maxOutputTokens?: number;
  }): Promise<T> {
    if (!params.apiKey.trim()) {
      throw createAppError('LL-AUTH-101');
    }

    const modelId = normalizeModelId(params.modelId);
    if (!modelId) {
      throw createAppError('LL-NET-207');
    }

    const timeoutMs = params.timeoutMs ?? EVALUATE_TIMEOUT_MS;
    const url = `${this.baseUrl}/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;

    const parts: Array<Record<string, unknown>> = [{ text: params.promptText }];
    const clips = params.clips ?? [];
    for (const clip of clips) {
      parts.push({
        inlineData: {
          mimeType: 'audio/wav',
          data: clip.wavBase64,
        },
      });
    }

    const requestBody = JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
        ...(params.maxOutputTokens !== undefined
          ? { maxOutputTokens: params.maxOutputTokens }
          : {}),
      },
    });

    const sendAttempt = async (): Promise<Response> => {
      return await this.fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': params.apiKey,
          },
          body: requestBody,
        },
        timeoutMs,
        params.signal,
      );
    };

    let response: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        response = await sendAttempt();
        if (response.status === 503 && attempt === 0 && !params.signal?.aborted) {
          await delay(this.retryDelayMs);
          continue;
        }
        break;
      } catch (err) {
        if (params.signal?.aborted) {
          throw createAppError('LL-EVAL-506', {
            safeContext: {
              operation: 'evaluateJson',
              reason: 'aborted',
              timeoutMs,
            },
          });
        }
        const timedOut = isAbortError(err);
        const retryOnTimeout = params.retryOnTimeout ?? true;
        if (timedOut && retryOnTimeout && attempt === 0) {
          await delay(this.retryDelayMs);
          continue;
        }
        throw createAppError('LL-EVAL-506', {
          safeContext: {
            operation: 'evaluateJson',
            reason: timedOut ? 'timeout' : 'network_error',
            timeoutMs,
          },
        });
      }
    }

    if (!response) {
      throw createAppError('LL-EVAL-506', {
        safeContext: {
          operation: 'evaluateJson',
          reason: 'timeout',
          timeoutMs,
        },
      });
    }

    if (!response.ok) {
      throw this.mapEvaluateErrorStatus(response.status, clips.length > 0);
    }

    let rawEnvelope: RawGenerateContentResponse;
    try {
      rawEnvelope = (await response.json()) as RawGenerateContentResponse;
    } catch {
      throw createAppError('LL-EVAL-502');
    }

    const envelopeParts = rawEnvelope.candidates?.[0]?.content?.parts ?? [];
    const nonThoughtParts = envelopeParts
      .filter((part) => part.thought !== true && typeof part.text === 'string')
      .map((part) => part.text ?? '')
      .filter((text) => text.length > 0);
    const fallbackAllParts =
      nonThoughtParts.length > 0
        ? nonThoughtParts
        : envelopeParts
            .map((part) => (typeof part.text === 'string' ? part.text : ''))
            .filter((text) => text.length > 0);

    const combinedText = fallbackAllParts.join('');
    if (!combinedText.trim()) {
      throw createAppError('LL-EVAL-502');
    }

    try {
      return JSON.parse(stripJsonCodeFence(combinedText)) as T;
    } catch {
      throw createAppError('LL-EVAL-502');
    }
  }
}
