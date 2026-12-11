import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { SpeakingPartnerBar } from '../../src/ui/components/m4/SpeakingPartnerBar';

const startVoicePreview = vi.hoisted(() => vi.fn());
vi.mock('../../src/state/voicePreview', () => ({ startVoicePreview }));

function setKey(on: boolean) {
  useAppStore.setState({
    activeKeyId: on ? 'k1' : null,
    apiKeys: on
      ? [{ id: 'k1', label: 'k', apiKey: '', isActive: true, updatedAt: 1 } as never]
      : [],
  });
}

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const done = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { done, resolve, reject };
}

describe('voice preview button (UX-STG-34, D-3)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    startVoicePreview.mockReset();
  });
  afterEach(() => cleanup());

  it('is hidden without an active key', () => {
    setKey(false);
    render(<SpeakingPartnerBar activeLanguage="en" defaultVoiceName="Aoede" />);
    expect(screen.queryByTestId('partner-voice-preview-btn')).not.toBeInTheDocument();
  });

  it('is hidden while a session is running', () => {
    setKey(true);
    useSessionStore.setState({ sessionState: 'Ready' });
    render(<SpeakingPartnerBar activeLanguage="en" defaultVoiceName="Aoede" />);
    expect(screen.queryByTestId('partner-voice-preview-btn')).not.toBeInTheDocument();
  });

  it('starts inside the click, shows "Đang tạo giọng…", and returns to the idle label', async () => {
    setKey(true);
    const d = deferred();
    startVoicePreview.mockReturnValue({ done: d.done, cancel: vi.fn() });
    render(<SpeakingPartnerBar activeLanguage="en" defaultVoiceName="Aoede" />);
    const btn = screen.getByTestId('partner-voice-preview-btn');
    expect(btn).toHaveTextContent('Nghe thử giọng Aoede');
    fireEvent.click(btn);
    expect(startVoicePreview).toHaveBeenCalledWith({ voice: 'Aoede', language: 'en' });
    expect(btn).toHaveTextContent('Đang tạo giọng…');
    await act(async () => d.resolve());
    await waitFor(() => expect(btn).toHaveTextContent('Nghe thử giọng Aoede'));
  });

  it('shows the standard LL-* error next to the button', async () => {
    setKey(true);
    const d = deferred();
    startVoicePreview.mockReturnValue({ done: d.done, cancel: vi.fn() });
    render(<SpeakingPartnerBar activeLanguage="en" defaultVoiceName="Aoede" />);
    fireEvent.click(screen.getByTestId('partner-voice-preview-btn'));
    await act(async () => d.reject(createAppError('LL-NET-205')));
    const alert = await screen.findByTestId('partner-voice-preview-error');
    expect(alert).toHaveTextContent('LL-NET-205');
  });

  it('cancels on a second click and when the sheet unmounts', () => {
    setKey(true);
    const cancel = vi.fn();
    startVoicePreview.mockReturnValue({ done: new Promise<void>(() => undefined), cancel });
    const { unmount } = render(<SpeakingPartnerBar activeLanguage="en" defaultVoiceName="Aoede" />);
    const btn = screen.getByTestId('partner-voice-preview-btn');
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(btn).toHaveTextContent('Nghe thử giọng Aoede');
    fireEvent.click(btn);
    unmount();
    expect(cancel).toHaveBeenCalledTimes(2);
  });
});
