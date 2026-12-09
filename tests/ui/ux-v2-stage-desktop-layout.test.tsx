import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { StageScreen } from '../../src/ui/screens/StageScreen';

/**
 * Desktop 1280x720 regression: with the chrome above/below the Stage grid, the transcript column was
 * squeezed to ~181px, leaving a ~48px `role="log"` while the inline Hint panel was open, so the "jump
 * to latest" button covered the words. jsdom has no layout, so these pin the CSS contract that keeps
 * the log usable: a floor on the column/log height and a grid that scrolls instead of clipping.
 */
describe('Stage desktop layout keeps the transcript usable with the Hint panel open', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      adapters: {
        target: 'web',
        audio: {
          isMicGateOpen: vi.fn(() => false),
          isPlaying: vi.fn(() => false),
          onRouteChange: vi.fn(() => () => undefined),
        },
        localDb: { listMistakes: vi.fn(async () => []), listPhrasebook: vi.fn(async () => []) },
        keyStorage: {},
        cloudSync: {},
      } as unknown as PlatformAdapters,
      isSecureContext: true,
      activeScreen: 'stage',
    });
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeLanguage: 'en',
      activeTrack: 'everyday',
      activeMode: 'coach',
      activeTargetBand: 'B1',
      micMode: 'hands_free',
      transcriptLevel: 3,
      turns: [
        {
          id: 't1',
          role: 'ai',
          text: 'Would you like a coffee?',
          committedAt: 1,
        } as never,
      ],
    });
  });
  afterEach(() => cleanup());

  it('floors the transcript column and the log height on lg and scrolls the grid instead of clipping', () => {
    render(<StageScreen />);
    fireEvent.click(screen.getByRole('button', { name: /gợi ý/i, expanded: false }));
    expect(screen.getByTestId('hint-vi-rescue-form')).toBeInTheDocument();

    const scroll = screen.getByTestId('stage-scroll-region');
    expect(scroll.className).toMatch(/(^|\s)lg:overflow-y-auto(\s|$)/);
    expect(scroll.className).not.toMatch(/(^|\s)lg:overflow-hidden(\s|$)/);

    const column = screen.getByTestId('stage-transcript-region');
    expect(column.className).toMatch(/(^|\s)lg:min-h-\[21rem\](\s|$)/);
    expect(column.className).not.toMatch(/(^|\s)lg:min-h-0(\s|$)/);

    const log = screen.getByRole('log');
    expect(log.parentElement?.className).toMatch(/(^|\s)lg:min-h-40(\s|$)/);
  });
});
