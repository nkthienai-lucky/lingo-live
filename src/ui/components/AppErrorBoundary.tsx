import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { t } from '../../locales';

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
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload();
    }
  };

  override render() {
    if (this.state.hasError) {
      return (
        <main className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-12 text-center">
          <div
            role="alert"
            className="flex w-full flex-col items-center gap-3 rounded-2xl border border-[var(--state-recording)] bg-[var(--bg-surface)] p-6"
          >
            <AlertTriangle className="h-8 w-8 text-[var(--state-recording)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--text-primary)]">{t('errors.generic')}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('errors.reloadApp')}</span>
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
