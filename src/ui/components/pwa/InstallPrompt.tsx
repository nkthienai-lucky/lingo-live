import { Download } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import '../../../locales/lazy/platform';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import type { SessionState } from '../../../state/sessionTypes';
import { clearInstallEvent, getInstallEvent, subscribeInstallEvent } from './installEvent';

export const COMPLETED_SESSIONS_KEY = 'lingo.completedSessions.v1';
export const INSTALL_SNOOZE_KEY = 'lingo.installPrompt.snoozedAt.v1';
/** Sessions the learner must finish before the install card may appear (`UX-XC-45`). */
export const MIN_COMPLETED_SESSIONS = 2;
export const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

export interface InstallEligibilityInput {
  sessionState: SessionState;
  completedSessions: number;
  isStandalone: boolean;
  snoozedAt: number | null;
  now: number;
  /** Chromium gave us an install event, or this is iOS Safari where we can only show steps. */
  canInstall: boolean;
}

/** Pure rule: only after 2 finished sessions, only at Idle (never during/after a live session screen). */
export function shouldOfferInstall(input: InstallEligibilityInput): boolean {
  if (input.sessionState !== 'Idle' || input.isStandalone || !input.canInstall) {
    return false;
  }
  if (input.completedSessions < MIN_COMPLETED_SESSIONS) {
    return false;
  }
  return input.snoozedAt === null || input.now - input.snoozedAt >= INSTALL_SNOOZE_MS;
}

function readNumber(key: string): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function writeNumber(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Remembering is best effort.
  }
}

function detectStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function detectIosSafari(): boolean {
  const ua = navigator.userAgent;
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  return isIos && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
}

/**
 * "Install LingoLive" card. Counts completed sessions (Debrief reached) and offers installation only
 * at Idle after `MIN_COMPLETED_SESSIONS`; "Để sau" is remembered for 14 days. Lazy-loaded (`App`).
 */
export default function InstallPrompt() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const installEvent = useSyncExternalStore(subscribeInstallEvent, getInstallEvent, () => null);
  const [completed, setCompleted] = useState(() => readNumber(COMPLETED_SESSIONS_KEY) ?? 0);
  const [snoozedAt, setSnoozedAt] = useState(() => readNumber(INSTALL_SNOOZE_KEY));

  useEffect(
    () =>
      useSessionStore.subscribe((state, prev) => {
        if (state.sessionState === 'Debrief' && prev.sessionState !== 'Debrief') {
          const next = (readNumber(COMPLETED_SESSIONS_KEY) ?? 0) + 1;
          writeNumber(COMPLETED_SESSIONS_KEY, next);
          setCompleted(next);
        }
      }),
    [],
  );

  const showIosSteps = installEvent === null && detectIosSafari();
  if (
    !shouldOfferInstall({
      sessionState,
      completedSessions: completed,
      isStandalone: detectStandalone(),
      snoozedAt,
      now: Date.now(),
      canInstall: installEvent !== null || showIosSteps,
    })
  ) {
    return null;
  }

  const snooze = () => {
    const now = Date.now();
    writeNumber(INSTALL_SNOOZE_KEY, now);
    setSnoozedAt(now);
  };

  const install = async () => {
    const event = installEvent;
    if (!event) {
      return;
    }
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'dismissed') {
        snooze();
      }
    } catch {
      snooze();
    } finally {
      clearInstallEvent();
    }
  };

  return (
    <aside
      data-testid="pwa-install-prompt"
      aria-label={t('uxPlatform.install.title')}
      className="lingo-panel-in fixed inset-x-3 bottom-20 z-40 flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-primary)] shadow-lg sm:left-auto sm:w-96 lg:bottom-4"
    >
      <div className="flex items-start gap-2">
        <Download
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t('uxPlatform.install.title')}</p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {showIosSteps ? t('uxPlatform.install.iosSteps') : t('uxPlatform.install.body')}
          </p>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          data-testid="pwa-install-later-btn"
          onClick={snooze}
          className="lingo-press lingo-focusable inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
        >
          {t('uxPlatform.install.later')}
        </button>
        {!showIosSteps && (
          <button
            type="button"
            data-testid="pwa-install-btn"
            onClick={() => {
              void install();
            }}
            className="lingo-press lingo-focusable inline-flex min-h-11 items-center rounded-lg bg-[var(--accent-solid-bg)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
          >
            {t('uxPlatform.install.action')}
          </button>
        )}
      </div>
    </aside>
  );
}
