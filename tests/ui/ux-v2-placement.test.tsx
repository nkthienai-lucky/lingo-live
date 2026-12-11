import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLACEMENT_RUNGS } from '../../src/core/scoring/PlacementEvaluator';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { PlacementRuntimeState } from '../../src/state/sessionTypes';
import QuickPlacementModal from '../../src/ui/components/QuickPlacementModal';
import { seriousAxeViolations } from './helpers/axeScan';

function placement(over: Partial<PlacementRuntimeState> = {}): PlacementRuntimeState {
  return {
    status: 'active',
    language: 'en',
    rungs: PLACEMENT_RUNGS,
    currentRungIndex: 0,
    turns: [],
    clips: [],
    activeSpeakingSec: 0,
    isRecordingTurn: false,
    recordingElapsedSec: 0,
    outcome: null,
    error: null,
    ...over,
  };
}

const TURN = {
  rungIndex: 1 as const,
  durationLimitSec: 20 as const,
  transcript: '',
  activeSpeakingSec: 4,
};

function withKey() {
  useAppStore.setState({
    apiKeys: [
      {
        id: 'k1',
        label: 'Main',
        apiKey: '',
        isActive: true,
        discoveredLiveModels: [],
        discoveredEvalModels: [],
        updatedAt: 1,
      },
    ],
    activeKeyId: 'k1',
  });
}

beforeEach(() => {
  resetAppStoreForTesting();
  resetSessionStoreForTesting();
});
afterEach(cleanup);

describe('QuickPlacementModal v2 (UX-MODE-31, UX-NAV-14/15)', () => {
  it('"Hoàn tất" stays disabled until at least one clip exists; skip is a secondary link', async () => {
    useSessionStore.setState({ placementState: placement() });
    const { container } = render(<QuickPlacementModal isOpen onClose={vi.fn()} />);

    expect(screen.getByTestId('placement-finish-btn')).toBeDisabled();
    expect(screen.getByTestId('placement-skip-btn')).toHaveTextContent('Tôi mới bắt đầu (xếp A0)');

    act(() => {
      useSessionStore.setState({
        placementState: placement({ currentRungIndex: 1, turns: [TURN] }),
      });
    });
    expect(screen.getByTestId('placement-finish-btn')).toBeEnabled();
    // Mid-way the main action is the rung button, "Hoàn tất" is secondary.
    expect(screen.getByTestId('placement-finish-btn').className).not.toMatch(/accent-solid-bg/);
    expect(await seriousAxeViolations(container.ownerDocument.body)).toEqual([]);
  });

  it('asks before closing once a rung is captured; keep continues, discard resets', () => {
    const resetPlacement = vi.fn();
    const onClose = vi.fn();
    useSessionStore.setState({
      resetPlacement,
      placementState: placement({ currentRungIndex: 1, turns: [TURN] }),
    });
    render(<QuickPlacementModal isOpen onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.getByTestId('placement-confirm-close')).toHaveTextContent('Bạn đã thu 1 nấc');
    expect(onClose).not.toHaveBeenCalled();
    expect(resetPlacement).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('placement-confirm-keep-btn'));
    expect(screen.queryByTestId('placement-confirm-close')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    fireEvent.click(screen.getByTestId('placement-confirm-discard-btn'));
    expect(resetPlacement).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes immediately when nothing was captured yet', () => {
    const onClose = vi.fn();
    useSessionStore.setState({ placementState: placement() });
    render(<QuickPlacementModal isOpen onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByTestId('placement-confirm-close')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('result: primary CTA starts the first session at the placed level, inside the click', () => {
    withKey();
    const startSession = vi.fn(async () => undefined);
    const onClose = vi.fn();
    useSessionStore.setState({
      startSession,
      placementState: placement({
        status: 'completed',
        outcome: {
          recommendedLevel: 'A2',
          recommendedTrack: 'everyday',
          recommendedBand: 'A2',
          rationaleVi: 'Nói trôi chảy ở mức cơ bản.',
          usedRestCall: true,
        },
      }),
    });
    render(<QuickPlacementModal isOpen onClose={onClose} />);

    const cta = screen.getByTestId('placement-first-session-btn');
    expect(cta).toHaveTextContent('Nói bài đầu tiên ở A2');
    fireEvent.click(cta);
    // `startSession` is the store action that calls `initOnUserGesture` before its first await.
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('result without an active key keeps only "Áp dụng & Đóng" and explains why', () => {
    useSessionStore.setState({
      placementState: placement({
        status: 'completed',
        outcome: {
          recommendedLevel: 'A0',
          recommendedTrack: 'beginner',
          recommendedBand: 'A0',
          rationaleVi: 'Bỏ qua.',
          usedRestCall: false,
        },
      }),
    });
    render(<QuickPlacementModal isOpen onClose={vi.fn()} />);
    expect(screen.queryByTestId('placement-first-session-btn')).toBeNull();
    expect(screen.getByText(/Thêm API key trong Cài đặt/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Áp dụng & Đóng/ })).toBeInTheDocument();
  });
});
