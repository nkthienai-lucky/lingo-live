import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MistakeEntry, PhrasebookEntry } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { dismissMistake } from '../../src/state/mistakeReview';
import { setPhraseMastery } from '../../src/state/phraseMastery';

/** WP-3.5: local edits made outside the store (phrase status, "not a mistake") still reach Cloud Sync. */
describe('auto Google sync requests from phrase status and dismissed mistakes', () => {
  const runCloudSync = vi.fn(async () => ({}) as never);
  const phrase = { id: 'p1', language: 'en', phrase: 'hi', updatedAt: 1 } as PhrasebookEntry;
  const mistake = { id: 'm1', language: 'en', updatedAt: 1 } as MistakeEntry;

  beforeEach(() => {
    vi.useFakeTimers();
    resetAppStoreForTesting();
    runCloudSync.mockClear();
    useAppStore.setState({
      adapters: {
        localDb: {
          savePhrase: vi.fn(async () => undefined),
          upsertMistakes: vi.fn(async () => undefined),
        },
      } as never,
      googleAuthStatus: 'signed_in',
      googleDbReady: true,
      syncBusy: false,
      runCloudSync,
      phrasebook: [phrase],
      mistakes: [mistake],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces one cloud sync after a phrase status change', async () => {
    await setPhraseMastery('p1', 'usable');
    expect(runCloudSync).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2600);
    expect(runCloudSync).toHaveBeenCalledTimes(1);
  });

  it('debounces one cloud sync after dismissing a mistake', async () => {
    await dismissMistake('m1');
    await vi.advanceTimersByTimeAsync(2600);
    expect(runCloudSync).toHaveBeenCalledTimes(1);
  });

  it('does nothing when signed out', async () => {
    useAppStore.setState({ googleAuthStatus: 'signed_out' });
    await setPhraseMastery('p1', 'usable');
    await vi.advanceTimersByTimeAsync(2600);
    expect(runCloudSync).not.toHaveBeenCalled();
  });
});
