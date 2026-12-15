import { z } from 'zod';
import { bytesToBase64 } from '../audio/wavEncoder';
import { createAppError, LingoAppError, type LingoErrorCode } from '../errors/AppError';
import {
  CatalogPackSchema,
  ExamPackSchema,
  PackManifestSchema,
  ScenarioPackSchema,
  StudyPathPackSchema,
  isSafePackAssetPath,
  parseWithSchema,
} from '../storage/schemas';
import type {
  CatalogSituation,
  ExamPack,
  PackManifest,
  ScenarioPack,
  StudyPathPack,
} from '../storage/types';

const MANIFEST_PATH = '/packs/manifest.json';
const ScenarioPackListSchema = z.array(ScenarioPackSchema);

export interface LoadedImageAsset {
  mimeType: string;
  dataBase64: string;
}

export interface PackLoader {
  loadManifest(): Promise<PackManifest>;
  loadScenarioPackFile(path: string): Promise<ScenarioPack[]>;
  loadExamPack(path: string): Promise<ExamPack>;
  loadStudyPathPack?(path: string): Promise<StudyPathPack>;
  /**
   * Synchronous read of an already-loaded study path (no fetch). Lets a remounting screen start with
   * the pack instead of a loading or empty state (`UX-PERF-06`).
   */
  peekStudyPathPack?(path: string): StudyPathPack | undefined;
  loadCatalogPack?(path: string): Promise<CatalogSituation[]>;
  loadImageAsBase64(path: string): Promise<LoadedImageAsset>;
  clearCache(): void;
}

function validatePackPath(rawPath: string): string {
  const normalized = rawPath.trim();
  if (!isSafePackAssetPath(normalized)) {
    throw createAppError('LL-CNT-702', {
      safeContext: { reason: 'invalid_pack_path' },
    });
  }

  return normalized;
}

function inferImageMimeType(path: string, contentTypeHeader: string | null): string {
  const headerMime = contentTypeHeader?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (headerMime.startsWith('image/')) {
    return headerMime;
  }

  const lowerPath = path.toLowerCase();
  if (lowerPath.endsWith('.webp')) {
    return 'image/webp';
  }
  if (lowerPath.endsWith('.png')) {
    return 'image/png';
  }
  if (lowerPath.endsWith('.jpg') || lowerPath.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  return headerMime || 'application/octet-stream';
}

async function fetchOkResponse(
  fetchFn: typeof fetch,
  path: string,
  errorCode: LingoErrorCode,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchFn(path);
  } catch {
    throw createAppError(errorCode, {
      safeContext: { path, reason: 'network_error' },
    });
  }

  if (!response.ok) {
    throw createAppError(errorCode, {
      httpStatus: response.status,
      safeContext: { path },
    });
  }

  return response;
}

async function fetchJsonAndValidate<T>(
  fetchFn: typeof fetch,
  path: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await fetchOkResponse(fetchFn, path, 'LL-CNT-701');
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw createAppError('LL-CNT-702', {
      safeContext: { path, reason: 'invalid_json' },
    });
  }

  return parseWithSchema(schema, raw, 'LL-CNT-702');
}

async function fetchImageBase64(fetchFn: typeof fetch, path: string): Promise<LoadedImageAsset> {
  const response = await fetchOkResponse(fetchFn, path, 'LL-CNT-703');
  const rawContentType = response.headers?.get?.('content-type') ?? null;
  const headerMime = rawContentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!headerMime.startsWith('image/')) {
    throw createAppError('LL-CNT-701', {
      safeContext: {
        path,
        reason: 'unexpected_content_type',
        contentType: headerMime || 'missing',
      },
    });
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await response.arrayBuffer();
  } catch (err) {
    if (err instanceof LingoAppError) {
      throw err;
    }
    throw createAppError('LL-CNT-703', {
      safeContext: { path, reason: 'body_read_failed' },
    });
  }

  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw createAppError('LL-CNT-703', {
      safeContext: { path, reason: 'empty_asset' },
    });
  }

  return {
    mimeType: inferImageMimeType(path, rawContentType),
    dataBase64: bytesToBase64(bytes),
  };
}

function loadWithCache<T>(
  cache: Map<string, T>,
  inFlight: Map<string, Promise<T>>,
  key: string,
  fetcher: () => Promise<T>,
): Promise<T> {
  const cached = cache.get(key);
  if (cached !== undefined) {
    return Promise.resolve(cached);
  }

  const pending = inFlight.get(key);
  if (pending) {
    return pending;
  }

  const promise = fetcher()
    .then((value) => {
      if (inFlight.get(key) === promise) {
        cache.set(key, value);
      }
      return value;
    })
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    });

  inFlight.set(key, promise);
  return promise;
}

/**
 * Creates a lazy `fetch()` pack loader with in-memory caching, strict `/packs/` path
 * validation, and Zod schema verification (`ADR-001`, `SPEC-ERR-01`).
 */
export function createPackLoader(
  fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
): PackLoader {
  const manifestCache = new Map<string, PackManifest>();
  const manifestInFlight = new Map<string, Promise<PackManifest>>();
  const scenarioCache = new Map<string, ScenarioPack[]>();
  const scenarioInFlight = new Map<string, Promise<ScenarioPack[]>>();
  const examCache = new Map<string, ExamPack>();
  const examInFlight = new Map<string, Promise<ExamPack>>();
  const studyPathCache = new Map<string, StudyPathPack>();
  const studyPathInFlight = new Map<string, Promise<StudyPathPack>>();
  const catalogCache = new Map<string, CatalogSituation[]>();
  const catalogInFlight = new Map<string, Promise<CatalogSituation[]>>();
  const imageCache = new Map<string, LoadedImageAsset>();
  const imageInFlight = new Map<string, Promise<LoadedImageAsset>>();

  return {
    loadManifest(): Promise<PackManifest> {
      return loadWithCache(manifestCache, manifestInFlight, MANIFEST_PATH, () =>
        fetchJsonAndValidate(fetchFn, MANIFEST_PATH, PackManifestSchema),
      );
    },

    loadScenarioPackFile(path: string): Promise<ScenarioPack[]> {
      let safePath: string;
      try {
        safePath = validatePackPath(path);
      } catch (err) {
        return Promise.reject(err);
      }

      return loadWithCache(scenarioCache, scenarioInFlight, safePath, () =>
        fetchJsonAndValidate(fetchFn, safePath, ScenarioPackListSchema),
      );
    },

    loadExamPack(path: string): Promise<ExamPack> {
      let safePath: string;
      try {
        safePath = validatePackPath(path);
      } catch (err) {
        return Promise.reject(err);
      }

      return loadWithCache(examCache, examInFlight, safePath, () =>
        fetchJsonAndValidate(fetchFn, safePath, ExamPackSchema),
      );
    },

    loadStudyPathPack(path: string): Promise<StudyPathPack> {
      let safePath: string;
      try {
        safePath = validatePackPath(path);
      } catch (err) {
        return Promise.reject(err);
      }

      return loadWithCache(studyPathCache, studyPathInFlight, safePath, () =>
        fetchJsonAndValidate(fetchFn, safePath, StudyPathPackSchema),
      );
    },

    peekStudyPathPack(path: string): StudyPathPack | undefined {
      try {
        return studyPathCache.get(validatePackPath(path));
      } catch {
        return undefined;
      }
    },

    loadCatalogPack(path: string): Promise<CatalogSituation[]> {
      let safePath: string;
      try {
        safePath = validatePackPath(path);
      } catch (err) {
        return Promise.reject(err);
      }

      return loadWithCache(catalogCache, catalogInFlight, safePath, () =>
        fetchJsonAndValidate(fetchFn, safePath, CatalogPackSchema),
      );
    },

    loadImageAsBase64(path: string): Promise<LoadedImageAsset> {
      let safePath: string;
      try {
        safePath = validatePackPath(path);
      } catch (err) {
        return Promise.reject(err);
      }

      return loadWithCache(imageCache, imageInFlight, safePath, () =>
        fetchImageBase64(fetchFn, safePath),
      );
    },

    clearCache(): void {
      manifestCache.clear();
      manifestInFlight.clear();
      scenarioCache.clear();
      scenarioInFlight.clear();
      examCache.clear();
      examInFlight.clear();
      studyPathCache.clear();
      studyPathInFlight.clear();
      catalogCache.clear();
      catalogInFlight.clear();
      imageCache.clear();
      imageInFlight.clear();
    },
  };
}

/** Shared default `PackLoader` instance for application stores. */
export const defaultPackLoader: PackLoader = createPackLoader();
