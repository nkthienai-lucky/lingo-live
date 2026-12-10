import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { sessionShellActions, useSessionPhase } from '../../state/sessionPhase';
import { resetFailedLazyScreens } from '../utils/lazyWithRetry';
import { canReloadNow, reloadApp } from '../utils/reloadApp';

export interface AppErrorBoundaryProps {
  children: ReactNode;
  onReload?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level React ErrorBoundary wrapping lazy-loaded screens (`<Suspense>`)
 * so chunk or render failures surface an accessible recovery CTA without exposing raw error objects.
 * Reload is offered only when `BR-31` allows it (`Idle`/`Debrief`); inside a live session the only
 * action is to try rendering the screen again, so a crash never discards the session.
 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(): void {
    // Intentionally omit raw error logging to keep zero-telemetry / zero-secret guarantees.
  }

  private readonly handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    reloadApp();
  };

  private readonly handleRetry = () => {
    resetFailedLazyScreens();
    this.setState({ hasError: false });
  };

  private readonly handleHome = () => {
    if (useSessionPhase.getState().sessionState !== 'Idle') {
      sessionShellActions.resetToIdle();
    }
    useAppStore.getState().setActiveScreen('home');
    this.setState({ hasError: false });
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const canReload = canReloadNow();
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-12 text-center">
        <div
          role="alert"
          className="flex w-full flex-col items-center gap-3 rounded-2xl border border-[var(--state-recording)] bg-[var(--bg-surface)] p-6"
        >
          <AlertTriangle className="h-8 w-8 text-[var(--state-recording)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--text-primary)]">{t('errors.generic')}</p>
          {!canReload && (
            <p className="text-sm text-[var(--text-secondary)]">{t('uxShell.boundary.busyHint')}</p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {canReload ? (
              <>
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="lingo-press lingo-focusable inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>{t('errors.reloadApp')}</span>
                </button>
                <button
                  type="button"
                  onClick={this.handleHome}
                  className="lingo-press lingo-focusable inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
                >
                  <Home className="h-4 w-4" aria-hidden="true" />
                  <span>{t('uxShell.boundary.home')}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="lingo-press lingo-focusable inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>{t('errors.retry')}</span>
                </button>
                {/* Way out when the retry keeps failing: same teardown path as "Về trang chủ". */}
                <button
                  type="button"
                  onClick={this.handleHome}
                  className="lingo-press lingo-focusable inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
                >
                  <Home className="h-4 w-4" aria-hidden="true" />
                  <span>{t('uxShell.boundary.endSession')}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }
}
