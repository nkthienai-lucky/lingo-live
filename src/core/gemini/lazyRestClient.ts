import type { GeminiRestClient } from './RestClient';

/**
 * Defers loading the REST client (and its WAV/audio helpers) until the first network call so it stays
 * out of the initial entry chunk. Structurally compatible with `GeminiRestClient`'s public API.
 */
export function createLazyRestClient(): GeminiRestClient {
  let real: Promise<GeminiRestClient> | null = null;
  const load = (): Promise<GeminiRestClient> => {
    real ??= import('./RestClient').then((m) => new m.GeminiRestClient());
    return real;
  };
  return {
    discoverModels: async (...args) => (await load()).discoverModels(...args),
    evaluateJson: async (...args) => (await load()).evaluateJson(...args),
  } as GeminiRestClient;
}
