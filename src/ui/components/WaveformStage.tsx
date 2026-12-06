import {
  AlertTriangle,
  Home,
  KeyRound,
  Lock,
  MicOff,
  Radio,
  RefreshCw,
  Volume2,
  Waves,
} from 'lucide-react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';

const BAR_WEIGHTS = [0.45, 0.72, 0.95, 1.0, 0.88, 0.65, 0.42];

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
        className="flex flex-col gap-3 rounded-2xl border border-[var(--state-recording)] bg-[var(--bg-surface)] p-5"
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
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <span>{t('errors.exportBackup')}</span>
            </button>
          ) : recovery !== 'OPEN_HTTPS' && recovery !== 'NONE' ? (
            <button
              type="button"
              onClick={() => {
                void reconnectSession();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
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
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.waveformStage.goHomeBtn')}</span>
          </button>
        </div>
      </section>
    );
  }

  const borderClass = isUserSpeaking
    ? 'border-[var(--state-recording)]'
    : isAiSpeaking
      ? 'border-[var(--state-ai-speaking)]'
      : isReconnecting || isWaitingAi || isHandsFreePaused
        ? 'border-[var(--state-waiting)]'
        : 'border-[var(--border-subtle)]';

  return (
    <section
      aria-label={getStatusText()}
      className={`flex flex-col items-center justify-center gap-3 rounded-2xl border bg-[var(--bg-surface)] px-5 py-6 transition-colors ${borderClass} ${
        isExamLocked ? 'opacity-75' : ''
      }`}
    >
      <div className="flex h-14 items-center justify-center gap-1.5" aria-hidden="true">
        {isUserSpeaking ? (
          BAR_WEIGHTS.map((weight, idx) => {
            const heightPx = Math.round(12 + weight * normalizedEnergy * 40);
            return (
              <span
                key={idx}
                data-testid="waveform-bar"
                style={{ height: `${heightPx}px` }}
                className="w-2 rounded-full bg-[var(--state-recording)] transition-all duration-75"
              />
            );
          })
        ) : isAiSpeaking ? (
          <div className="flex items-center gap-2 text-[var(--state-ai-speaking)]">
            <Volume2 className="h-8 w-8 animate-pulse" />
            <Waves className="h-7 w-7 animate-pulse" />
          </div>
        ) : isConnecting || isEvaluating ? (
          <Radio className="h-8 w-8 animate-pulse text-[var(--state-ai-speaking)]" />
        ) : isReconnecting || isWaitingAi ? (
          <RefreshCw
            className={`h-7 w-7 text-[var(--state-waiting)] ${isReconnecting ? 'animate-spin' : 'animate-pulse'}`}
          />
        ) : isHandsFreePaused ? (
          <MicOff className="h-7 w-7 text-[var(--state-waiting)]" />
        ) : isExamLocked ? (
          <Lock className="h-7 w-7 text-[var(--text-secondary)]" />
        ) : (
          <div className="flex items-center gap-1.5">
            {[12, 18, 24, 18, 12].map((h, idx) => (
              <span
                key={idx}
                style={{ height: `${h}px` }}
                className="w-1.5 rounded-full bg-[var(--state-success)] opacity-75"
              />
            ))}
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
          <span className="rounded-full border border-[var(--state-waiting)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs text-[var(--state-waiting)]">
            sessionResumption
          </span>
        )}
      </div>
    </section>
  );
}
