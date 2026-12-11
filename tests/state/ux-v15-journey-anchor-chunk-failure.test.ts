import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type { AppSettings } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';

// The lazy XP chunk cannot load (offline after an update, `vite:preloadError`).
vi.mock('../../src/core/scoring/xpProgress', () => {
  throw new Error('chunk load failed');
});

const NOW = 5_000_000;

function setupApp(settings: Partial<AppSettings> = {}) {
  const saveSettings = vi.fn<(next: AppSettings) => Promise<void>>(async () => undefined);
  const current = useAppStore.getState();
  useAppStore.setState({
    adapters: { target: 'web', localDb: { saveSettings } } as unknown as PlatformAdapters,
    manifest: { version: 1, scenarios: [], exams: [] },
    settings: {
      ...current.settings,
      preferredLanguage: 'en',
      preferredTrack: 'everyday',
      preferredBand: 'A2',
      ...settings,
    },
  });
  return saveSettings;
}

describe('placement journey anchor without the XP chunk (BR-38)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  it('still saves a verified placement anchor with the axis when the XP chunk fails to load', async () => {
    const saveSettings = setupApp();

    await useAppStore.getState().selectSetupAxis({
      band: 'B1',
      journeyAnchor: { language: 'en', cefr: 'B1', source: 'placement' },
    });

    const anchor = { cefr: 'B1', anchoredAt: NOW, source: 'placement' };
    expect(useAppStore.getState().settings.speakingJourneyByLanguage?.en).toEqual(anchor);
    expect(useAppStore.getState().settings.preferredBand).toBe('B1');
    expect(saveSettings.mock.calls.at(-1)![0].speakingJourneyByLanguage?.en).toEqual(anchor);
    expect(useAppStore.getState().lastAppError).toBeNull();
  });

  it('never demotes a higher verified anchor through the fallback', async () => {
    const higher = { cefr: 'B2', anchoredAt: 1_000, source: 'checkpoint' } as const;
    setupApp({ speakingJourneyByLanguage: { en: higher } });

    await useAppStore.getState().selectSetupAxis({
      band: 'B1',
      journeyAnchor: { language: 'en', cefr: 'B1', source: 'placement' },
    });

    expect(useAppStore.getState().settings.speakingJourneyByLanguage?.en).toEqual(higher);
  });
});
