import '../../locales/lazy/components';
import { AlertTriangle, Home, KeyRound, Lock, MicOff, Radio, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { MIN_SPEECH_THRESHOLD } from '../../core/scoring/ActiveSpeakingCalculator';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { selectMicUiState } from '../../state/selectMicUiState';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';

const BAR_WEIGHTS = [0.45, 0.72, 0.95, 1.0, 0.88, 0.65, 0.42];
const AI_WAVE_DELAYS_MS = [0, 120, 240, 160, 280, 100, 40];
const AI_WAVE_HEIGHTS = ['h-6', 'h-8', 'h-10', 'h-11', 'h-10', 'h-8', 'h-6'];
const WAITING_DOT_DELAYS_MS = [0, 180, 360];
const QUIET_WARNING_AFTER_MS = 2_000;
const QUIET_POLL_MS = 250;
const MIN_BAR_SCALE = 0.22;

export interface WaveformStageProps {
  onOpenKeyVault?: () => void;
}

/**
 * Minimalist accessible audio/connection stage indicator (`SPEC-UX-01` §4).
 * Mic/turn state comes from `selectMicUiState` (`UX-STG-02`). The input level is read through a ref and
 * `requestAnimationFrame` (never React state) so the 10 Hz `rmsEnergy` stream does not re-render the
 * Stage (`UX-STG-15`, `UX-STG-33`). On mobile the orb is hidden: the Turn Pill in the dock replaces it.
 */
const ORB_MEDIA = '(min-width: 1024px)';

function subscribeOrbMedia(onChange: () => void): () => void {
  const query = typeof window.matchMedia === 'function' ? window.matchMedia(ORB_MEDIA) : null;
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
}

/** No `matchMedia` (tests, old engines): treat the orb as shown so nothing is skipped. */
function isOrbMediaShown(): boolean {
  return typeof window.matchMedia !== 'function' || window.matchMedia(ORB_MEDIA).matches;
}

export function WaveformStage({ onOpenKeyVault }: WaveformStageProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const readySubState = useSessionStore((s) => s.readySubState);
  const micUi = useSessionStore(useShallow((s) => selectMicUiState(s)));
  const reconnectAttempt = useSessionStore((s) => s.reconnectAttempt);
  const reconnectReason = useSessionStore((s) => s.reconnectReason);
  const resumptionHandle = useSessionStore((s) => s.resumptionHandle);
  const error = useSessionStore((s) => s.error);
  const reconnectSession = useSessionStore((s) => s.reconnectSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const isConnecting = sessionState === 'Connecting' || sessionState === 'SetupPending';
  const isReconnecting = sessionState === 'Reconnecting';
  const isEvaluating = sessionState === 'Evaluating';
  const isError = sessionState === 'ErrorFallback';
  const isHandsFreePaused = sessionState === 'Ready' && micUi.kind === 'paused';
  const isUserSpeaking =
    sessionState === 'Ready' &&
    !isHandsFreePaused &&
    (readySubState === 'UserSpeaking' || readySubState === 'ShadowingUser');
  const isAiSpeaking =
    sessionState === 'Ready' &&
    (readySubState === 'AiSpeaking' ||
      readySubState === 'ShadowingModel' ||
      readySubState === 'ShadowingCompare');
  const isAiFinishing = sessionState === 'Ready' && micUi.kind === 'ai_finishing';
  const isExamLocked =
    sessionState === 'Ready' && (readySubState === 'ReadingPrompt' || readySubState === 'ExamPrep');
  const isWaitingAi =
    sessionState === 'Ready' && (readySubState === 'WaitingAI' || readySubState === 'SilenceNudge');

  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const aiBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const audio = useAppStore((s) => s.adapters?.audio);
  const [isAiLevelDriven, setIsAiLevelDriven] = useState(false);
  const signalRef = useRef<HTMLSpanElement | null>(null);
  const [isTooQuiet, setIsTooQuiet] = useState(false);

  // AI bars follow the real output loudness when the engine can measure it; otherwise (HTML-audio
  // slow path, native engine, reduced motion) they keep the fixed animation (`UX-STG-26`).
  // The orb is `display: none` below `lg` (phones): its frame loops then only wake the main thread
  // 60 times a second for nothing, competing with the transcript scroll (`UX-PERF-18`).
  const isOrbShown = useSyncExternalStore(subscribeOrbMedia, isOrbMediaShown, () => true);

  useEffect(() => {
    const reduced =
      document.documentElement.dataset.motion === 'reduce' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    if (
      !isOrbShown ||
      !isAiSpeaking ||
      isAiFinishing ||
      reduced ||
      typeof audio?.getOutputLevel !== 'function'
    ) {
      setIsAiLevelDriven(false);
      return;
    }
    let level = 0;
    let driven = false;
    let rafId = 0;
    const bars = aiBarRefs.current;
    const paint = () => {
      const raw = audio.getOutputLevel?.() ?? null;
      if (raw === null) {
        if (driven) {
          driven = false;
          setIsAiLevelDriven(false);
        }
      } else {
        if (!driven) {
          driven = true;
          setIsAiLevelDriven(true);
        }
        level += (raw - level) * 0.35;
        const normalized = Math.min(1, Math.max(0.12, level * 4));
        BAR_WEIGHTS.forEach((weight, idx) => {
          const bar = bars[idx];
          if (bar) {
            const scale = Math.max(MIN_BAR_SCALE, Math.min(1, weight * normalized));
            bar.style.transform = `scaleY(${scale.toFixed(3)})`;
          }
        });
      }
      rafId = requestAnimationFrame(paint);
    };
    rafId = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(rafId);
      bars.forEach((bar) => {
        if (bar) {
          bar.style.transform = '';
        }
      });
      setIsAiLevelDriven(false);
    };
  }, [audio, isAiSpeaking, isAiFinishing, isOrbShown]);

  useEffect(() => {
    if (!isUserSpeaking || !isOrbShown) {
      setIsTooQuiet(false);
      return;
    }
    let level = 0;
    let target = useSessionStore.getState().rmsEnergy;
    let rafId = 0;
    const unsubscribe = useSessionStore.subscribe((state) => {
      target = state.rmsEnergy;
    });
    const paint = () => {
      // Ease towards the latest 100 ms frame so the bars glide instead of stepping.
      level += (target - level) * 0.35;
      const normalized = Math.min(1, Math.max(0.12, level * 3.5));
      BAR_WEIGHTS.forEach((weight, idx) => {
        const bar = barRefs.current[idx];
        if (bar) {
          const scale = Math.max(MIN_BAR_SCALE, Math.min(1, weight * normalized));
          bar.style.transform = `scaleY(${scale.toFixed(3)})`;
        }
      });
      const signal = signalRef.current;
      if (signal) {
        const next =
          target > MIN_SPEECH_THRESHOLD
            ? t('uxMic.waveform.signalClear')
            : t('uxMic.waveform.recording');
        if (signal.textContent !== next) {
          signal.textContent = next;
        }
      }
      rafId = requestAnimationFrame(paint);
    };
    rafId = requestAnimationFrame(paint);

    let quietSince: number | null = Date.now();
    const quietTimer = setInterval(() => {
      const now = Date.now();
      if (target >= MIN_SPEECH_THRESHOLD) {
        quietSince = now;
        setIsTooQuiet(false);
        return;
      }
      if (quietSince !== null && now - quietSince >= QUIET_WARNING_AFTER_MS) {
        setIsTooQuiet(true);
      }
    }, QUIET_POLL_MS);

    return () => {
      unsubscribe();
      cancelAnimationFrame(rafId);
      clearInterval(quietTimer);
    };
  }, [isUserSpeaking, isOrbShown]);

  const getStatusText = (): string => {
    if (isReconnecting && reconnectReason === 'mic_mode_switch') {
      return t('uxMic.reconnect.micSwitch');
    }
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
        return isAiFinishing
          ? t('uxMic.waveform.finishing')
          : t('components.waveformStage.aiSpeaking');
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

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {isKeyOrModelRecovery ? (
            <button
              type="button"
              onClick={() => {
                if (onOpenKeyVault) {
                  onOpenKeyVault();
                  return;
                }
                resetToIdle();
                setActiveScreen('settings');
              }}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-2 text-sm font-semibold text-on-accent [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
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
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-2 text-sm font-semibold text-on-accent [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{t('errors.reloadApp')}</span>
            </button>
          ) : recovery === 'EXPORT_BACKUP' ? (
            <button
              type="button"
              onClick={() => {
                resetToIdle();
                setActiveScreen('settings');
              }}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-2 text-sm font-semibold text-on-accent [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
            >
              <span>{t('errors.exportBackup')}</span>
            </button>
          ) : recovery !== 'OPEN_HTTPS' && recovery !== 'NONE' ? (
            <button
              type="button"
              onClick={() => {
                void reconnectSession();
              }}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-2 text-sm font-semibold text-on-accent [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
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
            className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] ${
              recovery === 'OPEN_HTTPS' || recovery === 'NONE' ? 'sm:col-span-2' : ''
            }`}
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.waveformStage.goHomeBtn')}</span>
          </button>
        </div>
      </section>
    );
  }

  const stateSurfaceClass = isUserSpeaking
    ? 'border-[var(--state-recording)]/45 bg-[radial-gradient(ellipse_at_center,var(--tint-rec-bg)_0%,transparent_72%)]'
    : isAiSpeaking
      ? 'border-[var(--state-ai-speaking)]/45 bg-[radial-gradient(ellipse_at_center,var(--tint-ai-bg)_0%,transparent_72%)]'
      : isConnecting || isEvaluating
        ? 'border-[var(--accent-text)]/40 bg-[radial-gradient(ellipse_at_center,var(--tint-brand-bg)_0%,transparent_72%)]'
        : isReconnecting || isWaitingAi || isHandsFreePaused
          ? 'border-[var(--state-waiting)]/45 bg-[radial-gradient(ellipse_at_center,var(--tint-wait-bg)_0%,transparent_72%)]'
          : isExamLocked
            ? 'border-[var(--border-subtle)]/60 bg-[var(--bg-recessed)]/70 opacity-85'
            : 'border-[var(--border-subtle)]/70 bg-[radial-gradient(ellipse_at_center,var(--tint-success-bg)_0%,transparent_74%)]';

  const orbRingClass = isUserSpeaking
    ? 'border-[var(--state-recording)]/75 bg-[var(--tint-rec-bg)]/90'
    : isAiSpeaking
      ? 'border-[var(--state-ai-speaking)]/75 bg-[var(--tint-ai-bg)]/90'
      : isConnecting || isEvaluating
        ? 'border-[var(--accent-text)]/55 bg-[var(--tint-brand-bg)]/80'
        : isReconnecting || isWaitingAi || isHandsFreePaused
          ? 'border-[var(--state-waiting)]/60 bg-[var(--tint-wait-bg)]/80'
          : isExamLocked
            ? 'border-[var(--border-control)]/70 bg-[var(--bg-recessed)]'
            : 'border-[var(--state-success)]/55 bg-[var(--tint-success-bg)]/80';

  const orbMicroStatus = isUserSpeaking
    ? t('uxMic.waveform.recording')
    : isAiSpeaking
      ? t('uxMic.waveform.aiLive')
      : isConnecting
        ? t('uxMic.waveform.setupChannel')
        : isEvaluating
          ? t('uxMic.waveform.evaluating')
          : null;

  return (
    <section
      aria-label={t('uxMic.waveform.regionLabel')}
      className={`flex min-h-[144px] max-lg:hidden sm:min-h-[164px] flex-col items-center justify-center gap-3 rounded-2xl border-2 px-5 py-5 transition-[border-color,background-color] duration-300 ease-out ${stateSurfaceClass}`}
    >
      <div
        className="relative flex h-[104px] w-[104px] items-center justify-center"
        aria-hidden="true"
      >
        {(isUserSpeaking || isAiSpeaking) && (
          <span
            className={`lingo-orb-halo pointer-events-none absolute -inset-2.5 rounded-full border motion-reduce:animate-none ${
              isUserSpeaking
                ? 'border-[var(--state-recording)]/45 bg-[var(--state-recording)]/12'
                : 'border-[var(--state-ai-speaking)]/45 bg-[var(--state-ai-speaking)]/12'
            }`}
          />
        )}

        {(isConnecting || isEvaluating) && (
          <span className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-transparent border-t-[var(--accent-text)]/80 border-r-[var(--accent-text)]/35 animate-spin motion-reduce:animate-none" />
        )}

        <div
          className={`relative flex h-[104px] w-[104px] items-center justify-center rounded-full border-2 transition-[border-color,background-color] duration-300 ${orbRingClass}`}
        >
          <span className="pointer-events-none absolute inset-1.5 rounded-full border border-white/10" />

          {isUserSpeaking ? (
            <div className="relative flex h-12 items-center justify-center gap-1.5">
              {BAR_WEIGHTS.map((weight, idx) => (
                <span
                  key={idx}
                  ref={(node) => {
                    barRefs.current[idx] = node;
                  }}
                  data-testid="waveform-bar"
                  style={{
                    transform: `scaleY(${Math.max(MIN_BAR_SCALE, weight * 0.3).toFixed(3)})`,
                  }}
                  className="h-11 w-1.5 origin-center rounded-full bg-[var(--state-recording)]"
                />
              ))}
            </div>
          ) : isAiSpeaking ? (
            <div className="relative flex h-12 items-center justify-center gap-1.5">
              {AI_WAVE_DELAYS_MS.map((delayMs, idx) => (
                <span
                  key={idx}
                  ref={(el) => {
                    aiBarRefs.current[idx] = el;
                  }}
                  data-testid="waveform-bar"
                  data-level-driven={isAiLevelDriven ? 'true' : undefined}
                  style={{ animationDelay: `${delayMs}ms` }}
                  className={`${AI_WAVE_HEIGHTS[idx] ?? 'h-8'} w-1.5 origin-center rounded-full bg-[var(--state-ai-speaking)] ${
                    isAiFinishing
                      ? 'scale-y-50 opacity-60'
                      : isAiLevelDriven
                        ? ''
                        : 'animate-[lingo-wave_1.1s_ease-in-out_infinite] motion-reduce:animate-none'
                  }`}
                />
              ))}
            </div>
          ) : isConnecting || isEvaluating ? (
            <div className="relative flex h-14 w-14 items-center justify-center">
              <span className="absolute inset-0 rounded-full border border-[var(--accent-text)]/40 animate-[lingo-breathe_2.2s_ease-in-out_infinite] motion-reduce:animate-none" />
              <Radio className="relative h-7 w-7 animate-pulse motion-reduce:animate-none text-[var(--accent-text)]" />
            </div>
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
            <div className="relative flex h-12 w-12 items-center justify-center">
              <span className="absolute inset-0 rounded-full border-2 border-[var(--state-success)]/70 bg-[var(--tint-success-bg)] animate-[lingo-breathe_2.4s_ease-in-out_infinite] motion-reduce:animate-none" />
              <span className="relative h-3.5 w-3.5 rounded-full bg-[var(--state-success)]" />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col items-center gap-1 text-center">
        <p
          className={`text-sm font-semibold tracking-tight ${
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

        {orbMicroStatus && (
          <span
            ref={isUserSpeaking ? signalRef : undefined}
            className="text-2xs font-medium text-[var(--text-secondary)]"
          >
            {orbMicroStatus}
          </span>
        )}

        {isUserSpeaking && isTooQuiet && (
          <span className="text-2xs font-semibold text-[var(--state-waiting)]">
            {t('uxMic.waveform.tooQuiet')}
          </span>
        )}

        {isReconnecting && reconnectReason !== 'mic_mode_switch' && reconnectAttempt > 0 && (
          <span className="rounded-full bg-[var(--tint-wait-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
            {t('uxMic.reconnect.counter', { attempt: reconnectAttempt })}
          </span>
        )}

        {isReconnecting && resumptionHandle && (
          <span className="rounded-full bg-[var(--tint-wait-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
            {t('uxMic.waveform.keepContext')}
          </span>
        )}
      </div>
    </section>
  );
}
