import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { HintRescueSheet } from '../../src/ui/components/HintRescueSheet';

function setViewport(isMobile: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: isMobile && query.includes('max-width'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
}

describe('HintRescueSheet as a real sheet (UX-STG-06/07, UX-XC-12)', () => {
  let release: Mock<() => void>;
  let suspend: Mock<(reason: string) => () => void>;
  let originalSuspend: ReturnType<typeof useSessionStore.getState>['suspendMicGate'];

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    release = vi.fn<() => void>();
    suspend = vi.fn(() => release);
    originalSuspend = useSessionStore.getState().suspendMicGate;
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'roleplay',
      activeLanguage: 'en',
      suspendMicGate: suspend,
    });
  });
  afterEach(() => {
    cleanup();
    useSessionStore.setState({ suspendMicGate: originalSuspend });
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('opens as a labelled dialog on mobile, closes with Escape and returns focus', () => {
    setViewport(true);
    const onToggle = vi.fn();
    const { rerender } = render(<HintRescueSheet isOpen={false} onToggle={onToggle} />);
    const toggle = screen.getByRole('button', { name: /gợi ý/i, expanded: false });
    toggle.focus();

    rerender(<HintRescueSheet isOpen={true} onToggle={onToggle} />);
    const dialog = screen.getByRole('dialog', { name: 'Gợi ý hội thoại' });
    expect(dialog).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(<HintRescueSheet isOpen={false} onToggle={onToggle} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it('offers a close button that is at least 44px', () => {
    setViewport(true);
    const onToggle = vi.fn();
    render(<HintRescueSheet isOpen={true} onToggle={onToggle} />);
    const close = screen.getByRole('button', { name: 'Đóng gợi ý' });
    expect(close.className).toContain('min-h-11');
    expect(close.className).toContain('min-w-11');
    fireEvent.click(close);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('keeps the inline panel on desktop widths', () => {
    setViewport(false);
    render(<HintRescueSheet isOpen={true} onToggle={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('hint-vi-rescue-form')).toBeInTheDocument();
  });

  it('pauses the mic while the translate box has focus and says so', () => {
    setViewport(true);
    render(<HintRescueSheet isOpen={true} onToggle={vi.fn()} />);
    const input = screen.getByTestId('hint-vi-rescue-input');
    expect(screen.queryByText('Mic tạm dừng khi gõ')).not.toBeInTheDocument();

    act(() => input.focus());
    expect(suspend).toHaveBeenCalledTimes(1);
    expect(suspend).toHaveBeenCalledWith('hint_typing');
    expect(screen.getByText('Mic tạm dừng khi gõ')).toBeInTheDocument();

    fireEvent.blur(input);
    expect(release).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Mic tạm dừng khi gõ')).not.toBeInTheDocument();
  });

  it('releases the mic hold when the sheet closes while typing', () => {
    setViewport(true);
    const { rerender } = render(<HintRescueSheet isOpen={true} onToggle={vi.fn()} />);
    act(() => screen.getByTestId('hint-vi-rescue-input').focus());
    expect(suspend).toHaveBeenCalledTimes(1);
    rerender(<HintRescueSheet isOpen={false} onToggle={vi.fn()} />);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases the mic hold when rotating across the 640px breakpoint unmounts the focused field', () => {
    let isMobile = false;
    const listeners = new Set<() => void>();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        get matches() {
          return isMobile && query.includes('max-width');
        },
        media: query,
        addEventListener: (_: string, cb: () => void) => listeners.add(cb),
        removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        onchange: null,
        dispatchEvent: () => false,
      }),
    });
    render(<HintRescueSheet isOpen={true} onToggle={vi.fn()} />);
    const inlineInput = screen.getByTestId('hint-vi-rescue-input');
    act(() => inlineInput.focus());
    expect(suspend).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();

    // Rotate: the inline panel unmounts (no blur is delivered) and the sheet mounts a fresh field.
    act(() => {
      isMobile = true;
      listeners.forEach((cb) => cb());
    });
    expect(screen.getByTestId('hint-vi-rescue-input')).not.toBe(inlineInput);
    expect(release).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Mic tạm dừng khi gõ')).not.toBeInTheDocument();
  });

  it('does not claim a pause outside a live session', () => {
    setViewport(true);
    useSessionStore.setState({ sessionState: 'Idle' });
    render(<HintRescueSheet isOpen={true} onToggle={vi.fn()} />);
    act(() => screen.getByTestId('hint-vi-rescue-input').focus());
    expect(suspend).not.toHaveBeenCalled();
    expect(screen.queryByText('Mic tạm dừng khi gõ')).not.toBeInTheDocument();
  });
});
