import { Link2, Lock, Mic, MicOff, type LucideIcon } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import {
  selectMicUiState,
  type MicTurnOwner,
  type MicUiIcon,
  type MicUiState,
} from '../../../state/selectMicUiState';
import { useSessionStore } from '../../../state/sessionStore';

const ICONS: Record<MicUiIcon, LucideIcon> = {
  mic: Mic,
  mic_off: MicOff,
  lock: Lock,
  link: Link2,
};

const OWNER_CLASS: Record<MicTurnOwner, string> = {
  user: 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--text-primary)]',
  ai: 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] text-[var(--text-primary)]',
  system: 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--text-primary)]',
};

const ANNOUNCE_DEBOUNCE_MS = 400;
const CONNECT_TIMEOUT_SEC = 10;

/**
 * Announces the turn owner to screen readers (`UX-STG-16`, `UX-XC-15`): only when the owner changes,
 * debounced, never for `user_speaking`, and silent when `srAnnouncements` is `off`. A screen-reader
 * voice playing through the speaker could be picked up by the open mic, so this stays short.
 */
export function useTurnAnnouncement(micUi: MicUiState): string {
  const mode = useAppStore((s) => s.settings.srAnnouncements ?? 'short');
  const [text, setText] = useState('');
  const lastOwnerRef = useRef<MicTurnOwner | null>(null);
  const { turnOwner, kind, pillKey } = micUi;

  useEffect(() => {
    if (mode === 'off') {
      setText('');
      return;
    }
    if (kind === 'user_speaking') {
      lastOwnerRef.current = turnOwner;
      return;
    }
    if (lastOwnerRef.current === turnOwner) {
      return;
    }
    const timer = setTimeout(() => {
      lastOwnerRef.current = turnOwner;
      setText(
        mode === 'full' || turnOwner === 'system'
          ? t(pillKey)
          : t(turnOwner === 'ai' ? 'uxMic.announce.ai' : 'uxMic.announce.user'),
      );
    }, ANNOUNCE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [mode, turnOwner, kind, pillKey]);

  return text;
}

function useElapsedSeconds(active: boolean): number {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!active) {
      setSec(0);
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setSec(Math.min(CONNECT_TIMEOUT_SEC, Math.floor((Date.now() - startedAt) / 1000)));
    }, 500);
    return () => clearInterval(timer);
  }, [active]);
  return sec;
}

function reconnectText(reason: string | null, attempt: number): string {
  switch (reason) {
    case 'mic_mode_switch':
      return t('uxMic.reconnect.micSwitch');
    case 'direction_swap':
      return t('uxMic.reconnect.directionSwap');
    case 'tpm_rollover':
      return t('uxMic.reconnect.tpmRollover');
    default:
      return attempt > 0 ? t('uxMic.reconnect.attempt', { attempt }) : t('uxMic.reconnect.generic');
  }
}

/**
 * Turn Pill (`UX-STG-04`): one 40px chip in the mic dock that says whose turn it is, with a shape icon
 * next to the colour. It also carries the connection details (setup steps, reconnect attempt,
 * "end & grade" shortcut) that used to live in the waveform card.
 */
export const TurnPill = memo(function TurnPill() {
  const micUi = useSessionStore(useShallow((s) => selectMicUiState(s)));
  const sessionState = useSessionStore((s) => s.sessionState);
  const reconnectAttempt = useSessionStore((s) => s.reconnectAttempt);
  const reconnectReason = useSessionStore((s) => s.reconnectReason);
  const endSession = useSessionStore((s) => s.endSession);
  const announcement = useTurnAnnouncement(micUi);

  const isConnecting = sessionState === 'Connecting' || sessionState === 'SetupPending';
  const isReconnecting = sessionState === 'Reconnecting';
  const elapsed = useElapsedSeconds(isConnecting);
  const Icon = ICONS[micUi.icon];

  const label = isReconnecting
    ? reconnectText(reconnectReason, reconnectAttempt)
    : t(micUi.pillKey);

  return (
    <div className="flex w-full flex-col items-center gap-1.5">
      <div
        data-testid="turn-pill"
        data-owner={micUi.turnOwner}
        data-kind={micUi.kind}
        className={`inline-flex min-h-10 max-sm:min-h-11 max-w-full items-center gap-2 rounded-full border-2 py-1 pe-3.5 ps-1 text-sm font-bold [box-shadow:var(--shadow-sticker)] ${OWNER_CLASS[micUi.turnOwner]}`}
      >
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)]"
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="truncate">{label}</span>
      </div>

      {isConnecting && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
          <ol
            data-testid="turn-pill-steps"
            aria-label={t('uxMic.connect.stepsLabel')}
            className="flex items-center gap-2"
          >
            <li
              aria-current={sessionState === 'Connecting' ? 'step' : undefined}
              className={
                sessionState === 'Connecting' ? 'font-semibold text-[var(--text-primary)]' : ''
              }
            >
              {sessionState === 'SetupPending' ? '✓ ' : '1. '}
              {t('uxMic.connect.stepOpen')}
            </li>
            <li aria-hidden="true">›</li>
            <li
              aria-current={sessionState === 'SetupPending' ? 'step' : undefined}
              className={
                sessionState === 'SetupPending' ? 'font-semibold text-[var(--text-primary)]' : ''
              }
            >
              2. {t('uxMic.connect.stepSetup')}
            </li>
          </ol>
          <span data-testid="turn-pill-timeout" className="tabular-nums">
            {t('uxMic.connect.timeout', { sec: elapsed })}
          </span>
        </div>
      )}

      {isReconnecting && reconnectReason !== 'mic_mode_switch' && (
        <button
          type="button"
          onClick={() => {
            void endSession();
          }}
          className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
        >
          {t('uxMic.reconnect.endNow')}
        </button>
      )}

      <span data-testid="turn-announcer" role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
});
