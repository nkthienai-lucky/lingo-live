import { AlertTriangle, Home, KeyRound, Lock, MicOff, Radio, RefreshCw } from 'lucide-react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';

const BAR_WEIGHTS = [0.45, 0.72, 0.95, 1.0, 0.88, 0.65, 0.42];
const AI_WAVE_DELAYS_MS = [0, 140, 280, 140, 0];
const WAITING_DOT_DELAYS_MS = [0, 180, 360];

export interface WaveformStageProps {
  onOpenKeyVault?: () => void;
}

/**
 * Minimalist accessible audio/connection stage indicator (`SPEC-UX-01` §4).
 * Driven purely by `sessionStore` state and `rmsEnergy` with WCAG AA semantic tokens.
 */
export function WaveformStage({ onOpenKeyVault }: WaveformStageProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const readySubState = useSessionStore((s) => s.readySubState);
  const micMode = useSessionStore((s) => s.micMode);
  const isMicPaused = useSessionStore((s) => s.isMicPaused);
  const rmsEnergy = useSessionStore((s) => s.rmsEnergy);
  const resumptionHandle = useSessionStore((s) => s.resumptionHandle);
  const error = useSessionStore((s) => s.error);
  const reconnectSession = useSessionStore((s) => s.reconnectSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const isConnecting = sessionState === 'Connecting' || sessionState === 'SetupPending';
  const isReconnecting = sessionState === 'Reconnecting';
  const isEvaluating = sessionState === 'Evaluating';
  const isError = sessionState === 'ErrorFallback';
  const isUserSpeaking =
    sessionState === 'Ready' &&
    (readySubState === 'UserSpeaking' || readySubState === 'ShadowingUser');
  const isAiSpeaking =
    sessionState === 'Ready' &&
    (readySubState === 'AiSpeaking' ||
      readySubState === 'ShadowingModel' ||
      readySubState === 'ShadowingCompare');
  const isHandsFreePaused =
    sessionState === 'Ready' &&
    micMode === 'hands_free' &&
    isMicPaused &&
    readySubState === 'Listening';
  const isExamLocked =
    sessionState === 'Ready' && (readySubState === 'ReadingPrompt' || readySubState === 'ExamPrep');
  const isWaitingAi =
    sessionState === 'Ready' && (readySubState === 'WaitingAI' || readySubState === 'SilenceNudge');

  const normalizedEnergy = Math.min(1, Math.max(0.12, rmsEnergy * 3.5));

  const getStatusText = (): string => {
    if (isConnecting) {
      return t('components.waveformStage.connecting');
    }
    if (isReconnecting) {
      return resumptionHandle
        ? t('components.waveformStage.reconnectingWithHandle')
        : t('components.waveformStage.reconnecting');
    }
    if (isEvaluating) {
      return t('components.waveformStage.evaluating');
    }
    if (isError) {
      return t('components.waveformStage.disconnected');
    }
    if (sessionState !== 'Ready') {
      return t('components.waveformStage.idle');
    }
    if (isHandsFreePaused) {
      return t('components.waveformStage.micPaused');
    }
    switch (readySubState) {
      case 'UserSpeaking':
        return t('components.waveformStage.userSpeaking');
      case 'AiSpeaking':
        return t('components.waveformStage.aiSpeaking');
      case 'ReadingPrompt':
        return t('components.waveformStage.readingPrompt');
      case 'ExamPrep':
        return t('components.waveformStage.prep');
      case 'ShadowingModel':
        return t('components.waveformStage.shadowingModel');
      case 'ShadowingUser':
        return t('components.waveformStage.shadowingUser');
      case 'ShadowingCompare':
        return t('components.waveformStage.shadowingCompare');
      case 'WaitingAI':
      case 'SilenceNudge':
        return t('components.waveformStage.waitingAi');
      case 'Listening':
      default:
        return t('components.waveformStage.listening');
    }
  };

  if (isError) {
    const recovery = error?.recoveryAction ?? 'RETRY';
    const isKeyOrModelRecovery = recovery === 'SWITCH_KEY' || recovery === 'SELECT_MODEL';
    const alertHeading = isKeyOrModelRecovery
      ? recovery === 'SELECT_MODEL'
        ? t('errors.selectModel')
        : t('components.waveformStage.keyOrModelError')
      : recovery === 'REQUEST_MIC'
        ? t('components.waveformStage.micError')
        : recovery === 'OPEN_HTTPS'
          ? t('components.waveformStage.httpsError')
          : recovery === 'RELOAD_PWA'
            ? t('components.waveformStage.reloadRequired')
            : recovery === 'EXPORT_BACKUP'
              ? t('errors.exportBackup')
              : t('components.waveformStage.disconnected');

    const handleGoHome = () => {
      resetToIdle();
      setActiveScreen('home');
    };

    return (
      <section
        aria-label={alertHeading}
        className="flex flex-col gap-3 rounded-2xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-5 [box-shadow:var(--shadow-card)]"
      >
        <div
          role="alert"
          className="flex items-start gap-2.5 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold">{alertHeading}</p>
            <p className="text-[var(--text-primary)]">
              {formatUiError(error, t('errors.generic'))}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isKeyOrModelRecovery ? (
            <button
              type="button"
              onClick={() => {
                if (onOpenKeyVault) {
                  onOpenKeyVault();
                  return;
                }
                resetToIdle();
                setActiveScreen('library');
              }}
              className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{t('components.waveformStage.openKeyVaultBtn')}</span>
            </button>
          ) : recovery === 'RELOAD_PWA' ? (
            <button
              type="button"
              onClick={() => {
                window.location.reload();
              }}
              className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('errors.reloadApp')}</span>
            </button>
          ) : recovery === 'EXPORT_BACKUP' ? (
            <button
              type="button"
              onClick={() => {
                resetToIdle();
                setActiveScreen('library');
              }}
              className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <span>{t('errors.exportBackup')}</span>
            </button>
          ) : recovery !== 'OPEN_HTTPS' && recovery !== 'NONE' ? (
            <button
              type="button"
              onClick={() => {
                void reconnectSession();
              }}
              className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>
                {recovery === 'REQUEST_MIC'
                  ? t('components.waveformStage.retryBtn')
                  : t('components.waveformStage.reconnectBtn')}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleGoHome}
            className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.waveformStage.goHomeBtn')}</span>
          </button>
        </div>
      </section>
    );
  }

  const stateSurfaceClass = isUserSpeaking
    ? 'border-[var(--state-recording)] bg-[radial-gradient(ellipse_at_center,var(--tint-rec-bg)_0%,var(--bg-surface)_72%)]'
    : isAiSpeaking
      ? 'border-[var(--state-ai-speaking)] bg-[radial-gradient(ellipse_at_center,var(--tint-ai-bg)_0%,var(--bg-surface)_72%)]'
      : isConnecting || isEvaluating
        ? 'border-[var(--accent-text)] bg-[radial-gradient(ellipse_at_center,var(--tint-brand-bg)_0%,var(--bg-surface)_72%)]'
        : isReconnecting || isWaitingAi || isHandsFreePaused
          ? 'border-[var(--state-waiting)] bg-[radial-gradient(ellipse_at_center,var(--tint-wait-bg)_0%,var(--bg-surface)_72%)]'
          : isExamLocked
            ? 'border-[var(--border-subtle)] bg-[var(--bg-recessed)] opacity-80'
            : 'border-[var(--border-subtle)] bg-[radial-gradient(ellipse_at_center,var(--tint-success-bg)_0%,var(--bg-surface)_74%)]';

  return (
    <section
      aria-label={getStatusText()}
      className={`flex flex-col items-center justify-center gap-3 rounded-2xl border px-5 py-6 transition-colors [box-shadow:var(--shadow-card)] ${stateSurfaceClass}`}
    >
      <div className="flex h-14 items-center justify-center gap-1.5" aria-hidden="true">
        {isUserSpeaking ? (
          BAR_WEIGHTS.map((weight, idx) => {
            const scale = Number(Math.max(0.22, Math.min(1, weight * normalizedEnergy)).toFixed(3));
            return (
              <span
                key={idx}
                data-testid="waveform-bar"
                style={{ transform: `scaleY(${scale})` }}
                className="h-12 w-2 origin-center rounded-full bg-[var(--state-recording)] transition-transform duration-75 motion-reduce:transition-none"
              />
            );
          })
        ) : isAiSpeaking ? (
          <div className="flex h-12 items-center gap-1.5">
            {AI_WAVE_DELAYS_MS.map((delayMs, idx) => (
              <span
                key={idx}
                style={{ animationDelay: `${delayMs}ms` }}
                className="h-10 w-1.5 origin-center rounded-full bg-[var(--state-ai-speaking)] animate-[lingo-wave_1.1s_ease-in-out_infinite] motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : isConnecting || isEvaluating ? (
          <Radio className="h-8 w-8 animate-pulse motion-reduce:animate-none text-[var(--accent-text)]" />
        ) : isReconnecting ? (
          <RefreshCw className="h-7 w-7 animate-spin motion-reduce:animate-none text-[var(--state-waiting)]" />
        ) : isWaitingAi ? (
          <div className="flex items-center gap-2">
            {WAITING_DOT_DELAYS_MS.map((delayMs, idx) => (
              <span
                key={idx}
                style={{ animationDelay: `${delayMs}ms` }}
                className="h-2.5 w-2.5 rounded-full bg-[var(--state-waiting)] animate-[lingo-dot-pulse_1.2s_ease-in-out_infinite] motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : isHandsFreePaused ? (
          <MicOff className="h-7 w-7 text-[var(--state-waiting)]" />
        ) : isExamLocked ? (
          <Lock className="h-7 w-7 text-[var(--text-secondary)]" />
        ) : (
          <div className="relative flex h-11 w-11 items-center justify-center">
            <span className="absolute inset-0 rounded-full border-2 border-[var(--state-success)] bg-[var(--tint-success-bg)] animate-[lingo-breathe_2.4s_ease-in-out_infinite] motion-reduce:animate-none" />
            <span className="relative h-3.5 w-3.5 rounded-full bg-[var(--state-success)]" />
          </div>
        )}
      </div>

      <div className="flex flex-col items-center gap-1 text-center">
        <p
          aria-live="polite"
          className={`text-sm font-medium ${
            isUserSpeaking
              ? 'text-[var(--state-recording)]'
              : isAiSpeaking
                ? 'text-[var(--state-ai-speaking)]'
                : isReconnecting || isWaitingAi || isHandsFreePaused
                  ? 'text-[var(--state-waiting)]'
                  : 'text-[var(--text-primary)]'
          }`}
        >
          {getStatusText()}
        </p>

        {isReconnecting && resumptionHandle && (
          <span className="rounded-full border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
            Giữ nguyên hội thoại
          </span>
        )}
      </div>
    </section>
  );
}
