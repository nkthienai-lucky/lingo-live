import { Clock, History } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';
import { formatUiError } from '../../utils/formatUiError';
import {
  formatTrackLabel,
  formatTrainingModeLabel,
  isRubyAstLanguage,
} from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { SegmentedControl } from '../ui/SegmentedControl';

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
      className="lingo-panel-in flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('screens.library.tabs.history')}
          </h2>
        </div>

        {visibleSessions.length > 0 && (
          <SegmentedControl
            ariaLabel={t('components.mistakeBankPanel.languageFilterLabel')}
            scrollable
            size="sm"
            value={languageFilter}
            onChange={setLanguageFilter}
            options={[
              { value: 'all', label: t('components.mistakeBankPanel.filterAll') },
              ...languageProfiles.map((profile) => ({
                value: profile.code,
                label: profile.code.toUpperCase(),
              })),
            ]}
          />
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
            className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]"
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
            className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredSessions.map((session) => {
            const trustLevel = getEvaluationTrustLevel(session);
            const band = session.evaluation?.overallBand;
            const bandText =
              trustLevel === 'audio' && band
                ? t('screens.library.historyPanel.bandLabel', { band })
                : trustLevel === 'estimated' && band
                  ? t('debriefTrust.bandEstimated', { band })
                  : t('debriefTrust.bandUnscored');
            const isFallback = session.evaluationMode === 'text_fallback';
            return (
              <li
                key={session.id}
                className="lingo-card-hover flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 font-bold uppercase text-[var(--accent-text)]">
                      {session.language}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {formatTrackLabel(session.track)} · {formatTrainingModeLabel(session.mode)}
                    </span>
                    <span
                      data-trust={trustLevel}
                      className={`rounded-md px-2 py-0.5 tabular-nums font-semibold ${
                        trustLevel === 'audio'
                          ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                          : 'bg-[var(--bg-recessed)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {bandText}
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
                  className="lingo-press lingo-focusable min-h-11 inline-flex w-full shrink-0 items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] sm:w-auto"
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
