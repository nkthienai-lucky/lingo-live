import { Component, type ReactNode } from 'react';
import { t } from '../../locales';
import { InlineAlert } from './ui/InlineAlert';

export interface LazyPanelBoundaryProps {
  children: ReactNode;
  /** Called before the retry re-renders the children (e.g. to rebuild a rejected `lazy()` component). */
  onRetry: () => void;
  onClose: () => void;
}

/**
 * Contains a failed lazy overlay chunk (`vite:preloadError`, flaky network) so only that panel reports
 * the problem with retry/close; the screen and any live session behind it stay mounted (`BR-31`).
 */
export class LazyPanelBoundary extends Component<LazyPanelBoundaryProps, { hasError: boolean }> {
  override state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  override componentDidCatch(): void {
    // Raw errors are never logged (zero-telemetry / zero-secret guarantees).
  }

  private readonly handleRetry = () => {
    this.props.onRetry();
    this.setState({ hasError: false });
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="fixed inset-x-0 bottom-0 z-[70] mx-auto w-full max-w-md px-4 pb-6">
        <InlineAlert
          tone="danger"
          className="shadow-lg"
          actions={
            <>
              <button
                type="button"
                autoFocus
                onClick={this.handleRetry}
                className="lingo-press lingo-focusable inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-solid-bg)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
              >
                {t('errors.retry')}
              </button>
              <button
                type="button"
                onClick={this.props.onClose}
                className="lingo-press lingo-focusable inline-flex min-h-11 items-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
              >
                {t('uxShell.boundary.close')}
              </button>
            </>
          }
        >
          {t('uxShell.chunk.unavailable')}
        </InlineAlert>
      </div>
    );
  }
}
