import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebAudioEngine } from '../../src/adapters/web/WebAudioEngine';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { WaveformStage } from '../../src/ui/components/WaveformStage';

function withAudio(getOutputLevel: (() => number | null) | undefined): void {
  useAppStore.setState({
    adapters: { target: 'web', audio: { getOutputLevel } } as unknown as PlatformAdapters,
  });
}

describe('AI wave follows real output volume (UX-STG-26)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'AiSpeaking',
      activeLanguage: 'en',
      micMode: 'hands_free',
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('drives the bars from getOutputLevel and drops the fixed animation', async () => {
    withAudio(() => 0.5);
    render(<WaveformStage onOpenKeyVault={() => undefined} />);
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    const bars = screen.getAllByTestId('waveform-bar');
    expect(bars[3]).toHaveAttribute('data-level-driven', 'true');
    expect(bars[3]?.style.transform).toMatch(/^scaleY\(/);
    expect(bars[3]?.className).not.toContain('animate-[lingo-wave');
  });

  it('keeps the fixed animation when the level is unknown', async () => {
    withAudio(() => null);
    render(<WaveformStage onOpenKeyVault={() => undefined} />);
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    const bar = screen.getAllByTestId('waveform-bar')[3];
    expect(bar).not.toHaveAttribute('data-level-driven');
    expect(bar?.className).toContain('animate-[lingo-wave');
  });

  it('keeps the fixed animation for engines without a level meter', async () => {
    withAudio(undefined);
    render(<WaveformStage onOpenKeyVault={() => undefined} />);
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    expect(screen.getAllByTestId('waveform-bar')[0]?.className).toContain('animate-[lingo-wave');
  });
});

describe('WebAudioEngine.getOutputLevel', () => {
  it('is null with nothing playing, and an RMS from the analyser while sources are active', () => {
    const engine = new WebAudioEngine();
    expect(engine.getOutputLevel()).toBeNull();
    const internals = engine as unknown as Record<string, unknown>;
    internals.outputAnalyser = {
      getByteTimeDomainData: (buf: Uint8Array) => buf.fill(192),
    };
    internals.outputLevelBuffer = new Uint8Array(8);
    expect(engine.getOutputLevel()).toBeNull();
    (internals.activeSources as Set<unknown>).add({});
    expect(engine.getOutputLevel()).toBeCloseTo(0.5, 5);
    (internals.activeAudioEntries as Set<unknown>).add({});
    expect(engine.getOutputLevel()).toBeNull();
  });
});
