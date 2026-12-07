import { Clock, History } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';
import { formatUiError } from '../../utils/formatUiError';
import { formatTrainingModeLabel, isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

export interface LibraryHistoryPanelProps {
  visibleSessions: SessionRecord[];
}

/**
 * Session History panel inside `LibraryScreen` (`SPEC-UX-01` §4).
 * Supports language filtering, localized training mode labels, and past Debrief inspection.
 */
export function LibraryHistoryPanel({ visibleSessions }: LibraryHistoryPanelProps) {
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  void customLanguageProfiles.length;
  const languageProfiles = languageRegistry.listProfiles();

  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [historyError, setHistoryError] = useState<string | null>(null);

  const filteredSessions = useMemo(
    () =>
      languageFilter === 'all'
        ? visibleSessions
        : visibleSessions.filter((session) => session.language === languageFilter),
    [visibleSessions, languageFilter],
  );

  const handleViewPastDebrief = async (session: SessionRecord) => {
    setHistoryError(null);
    try {
      await useSessionStore.getState().viewPastSession(session);
      setActiveScreen('debrief');
    } catch (err) {
      setHistoryError(formatUiError(err));
    }
  };

  const handleGoHome = () => {
    const sessionState = useSessionStore.getState().sessionState;
    if (sessionState === 'Debrief' || sessionState === 'ErrorFallback') {
      useSessionStore.getState().resetToIdle();
    }
    setActiveScreen('home');
  };

  return (
    <section
      role="tabpanel"
      id="library-panel-history"
      aria-labelledby="library-tab-history"
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('screens.library.tabs.history')}
          </h2>
        </div>

        {visibleSessions.length > 0 && (
          <div
            role="group"
            aria-label={t('components.mistakeBankPanel.languageFilterLabel')}
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              aria-pressed={languageFilter === 'all'}
              onClick={() => setLanguageFilter('all')}
              className={`min-h-11 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                languageFilter === 'all'
                  ? 'border-[var(--accent-solid-bg)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('components.mistakeBankPanel.filterAll')}
            </button>
            {languageProfiles.map((profile) => {
              const active = languageFilter === profile.code;
              return (
                <button
                  key={profile.code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLanguageFilter(profile.code)}
                  className={`min-h-11 rounded-xl border px-3 py-1.5 text-xs font-semibold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                    active
                      ? 'border-[var(--accent-solid-bg)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                      : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {profile.code}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {historyError && (
        <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
          {historyError}
        </p>
      )}

      {visibleSessions.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
            <History className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {t('screens.library.historyPanel.empty')}
          </p>
          <button
            type="button"
            onClick={handleGoHome}
            className="min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            Về trang chủ để luyện
          </button>
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            Không có buổi học nào khớp ngôn ngữ đã chọn.
          </p>
          <button
            type="button"
            onClick={() => setLanguageFilter('all')}
            className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredSessions.map((session) => {
            const band = session.evaluation?.overallBand ?? session.targetBand;
            const isFallback = session.evaluationMode === 'text_fallback';
            return (
              <li
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 font-bold uppercase text-[var(--accent-text)]">
                      {session.language}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {session.track} · {formatTrainingModeLabel(session.mode)}
                    </span>
                    <span className="tabular-nums font-semibold text-[var(--state-success)]">
                      {t('screens.library.historyPanel.bandLabel', { band })}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-medium ${
                        isFallback
                          ? 'bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                          : 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                      }`}
                    >
                      {isFallback
                        ? t('screens.library.historyPanel.modeFallback')
                        : t('screens.library.historyPanel.modeAudio')}
                    </span>
                  </div>

                  <h3
                    lang={session.language}
                    className="text-sm font-semibold text-[var(--text-primary)]"
                  >
                    {isRubyAstLanguage(languageRegistry, session.language) ? (
                      <RubyText text={session.topicTitle} />
                    ) : (
                      session.topicTitle
                    )}
                  </h3>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                    <span>{new Date(session.createdAt).toLocaleString('vi-VN')}</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('screens.library.historyPanel.activeSpeaking', {
                        time: formatClock(session.activeSpeakingSec),
                      })}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void handleViewPastDebrief(session);
                  }}
                  className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  {t('screens.library.historyPanel.viewDebrief')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
