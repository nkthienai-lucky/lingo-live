import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import { t } from '../../src/locales';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { resetToastStoreForTesting, useToastStore } from '../../src/state/toastStore';
import { ErrorSurface } from '../../src/ui/components/ui/ErrorSurface';
import { InlineAlert } from '../../src/ui/components/ui/InlineAlert';
import { ToastRegion } from '../../src/ui/components/ui/ToastRegion';

describe('ErrorSurface (UX-XC-27, UX-XC-29)', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    resetToastStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('FATAL is a blocking alert without a close button and offers the recoveryAction CTA', () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ErrorSurface
        error={createAppError('LL-DB-607')}
        onAction={onAction}
        onDismiss={onDismiss}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(t('err.db.missing_core_stores'));
    expect(alert).toHaveTextContent('LL-DB-607');
    expect(screen.queryByRole('button', { name: t('uxShell.error.dismiss') })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.errorCta.exportBackup') }));
    expect(onAction).toHaveBeenCalledWith('EXPORT_BACKUP');
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('RECOVERABLE is a dismissible banner with a CTA mapped to its recoveryAction', () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ErrorSurface
        error={createAppError('LL-AUTH-102')}
        onAction={onAction}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(t('err.auth.invalid_key'));
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.errorCta.switchKey') }));
    expect(onAction).toHaveBeenCalledWith('SWITCH_KEY');
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.error.dismiss') }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('DEGRADED renders a warning (amber) banner, announced politely', () => {
    render(<ErrorSurface error={createAppError('LL-NET-205')} onAction={() => undefined} />);
    const surface = screen.getByTestId('error-surface');
    expect(surface).toHaveAttribute('data-tone', 'warning');
    expect(surface).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('INFO is a pill that hides itself after 5 seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<ErrorSurface error={createAppError('LL-AUD-307')} onDismiss={onDismiss} />);
    const surface = screen.getByTestId('error-surface');
    expect(surface).toHaveAttribute('data-surface', 'pill');
    expect(surface).toHaveAttribute('role', 'status');
    act(() => {
      vi.advanceTimersByTime(4_900);
    });
    expect(screen.getByTestId('error-surface')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByTestId('error-surface')).toBeNull();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('LL-DB-601 (DEGRADED but already recovered) is a pill, never a red banner', () => {
    render(<ErrorSurface error={createAppError('LL-DB-601')} />);
    const surface = screen.getByTestId('error-surface');
    expect(surface).toHaveAttribute('data-surface', 'pill');
    expect(surface).not.toHaveAttribute('data-tone', 'danger');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('uses polite (never assertive) announcements during a live session except for FATAL', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    const { rerender } = render(<ErrorSurface error={createAppError('LL-AUTH-102')} />);
    expect(screen.getByTestId('error-surface')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<ErrorSurface error={createAppError('LL-AUD-301')} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows the technical code small and copyable, message first', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<ErrorSurface error={createAppError('LL-NET-204')} />);
    const surface = screen.getByTestId('error-surface');
    const text = surface.textContent ?? '';
    expect(text.indexOf(t('err.net.rest_timeout'))).toBeLessThan(text.indexOf('LL-NET-204'));
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.error.copyCode') }));
    expect(writeText).toHaveBeenCalledWith('LL-NET-204');
    await screen.findByText(t('uxShell.error.copied'));
  });

  it('hides RELOAD_PWA CTA while a live session is running (BR-31)', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    const { unmount } = render(
      <ErrorSurface error={createAppError('LL-AUD-305')} onAction={() => undefined} />,
    );
    expect(screen.queryByRole('button', { name: t('uxShell.errorCta.reloadPwa') })).toBeNull();
    unmount();
    useSessionStore.setState({ sessionState: 'Idle' });
    render(<ErrorSurface error={createAppError('LL-AUD-305')} onAction={() => undefined} />);
    expect(
      screen.getByRole('button', { name: t('uxShell.errorCta.reloadPwa') }),
    ).toBeInTheDocument();
  });
});

describe('ErrorSurface unavailable CTAs never leave a dead end', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
  });
  afterEach(cleanup);

  it.each([
    ['LL-AUD-305', 'RELOAD_PWA', 'ErrorFallback'],
    ['LL-DB-607', 'EXPORT_BACKUP', 'Ready'],
    ['LL-AUD-301', 'OPEN_HTTPS', 'Ready'],
  ] as const)(
    'FATAL %s (%s) while %s drops the dead CTA and offers a close button',
    (code, _action, state) => {
      useSessionStore.setState({ sessionState: state });
      const onAction = vi.fn();
      const onDismiss = vi.fn();
      render(
        <ErrorSurface error={createAppError(code)} onAction={onAction} onDismiss={onDismiss} />,
      );
      expect(screen.queryByRole('button', { name: t('uxShell.errorCta.exportBackup') })).toBeNull();
      expect(screen.queryByRole('button', { name: t('uxShell.errorCta.reloadPwa') })).toBeNull();
      expect(screen.queryByRole('button', { name: t('uxShell.errorCta.openHttps') })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: t('uxShell.error.dismiss') }));
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onAction).not.toHaveBeenCalled();
    },
  );

  it('keeps a FATAL block without a close button while its CTA is usable', () => {
    useSessionStore.setState({ sessionState: 'Idle' });
    render(
      <ErrorSurface
        error={createAppError('LL-DB-607')}
        onAction={() => undefined}
        onDismiss={() => undefined}
      />,
    );
    expect(screen.queryByRole('button', { name: t('uxShell.error.dismiss') })).toBeNull();
  });
});

describe('InlineAlert', () => {
  afterEach(cleanup);

  it('uses role=alert only for the danger tone', () => {
    const { rerender } = render(<InlineAlert tone="danger">Lỗi</InlineAlert>);
    expect(screen.getByRole('alert')).toHaveTextContent('Lỗi');
    rerender(<InlineAlert tone="info">Thông tin</InlineAlert>);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Thông tin');
  });
});

describe('ToastRegion (UX-DS-22)', () => {
  beforeEach(() => {
    resetToastStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('keeps one polite live region mounted and renders pushed toasts that auto-dismiss', () => {
    vi.useFakeTimers();
    render(<ToastRegion />);
    const region = screen.getByTestId('toast-region');
    expect(region).toHaveAttribute('aria-live', 'polite');
    act(() => {
      useToastStore.getState().push({ tone: 'success', message: 'Sẵn sàng offline' });
    });
    expect(region).toHaveTextContent('Sẵn sàng offline');
    act(() => {
      vi.advanceTimersByTime(5_100);
    });
    expect(region).not.toHaveTextContent('Sẵn sàng offline');
  });

  it('lets the user dismiss a toast and caps the stack at three', () => {
    render(<ToastRegion />);
    act(() => {
      for (let i = 1; i <= 5; i += 1) {
        useToastStore.getState().push({ tone: 'info', message: `Tin ${i}`, ttlMs: 0 });
      }
    });
    expect(screen.getAllByTestId('toast-item')).toHaveLength(3);
    expect(screen.getByText('Tin 5')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: t('uxShell.error.dismiss') })[0]!);
    expect(screen.getAllByTestId('toast-item')).toHaveLength(2);
  });
});
