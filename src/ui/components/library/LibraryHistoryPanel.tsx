import '../../../locales/lazy/components';
import { Clock, History, RotateCcw } from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { useEffect, useMemo, useState } from 'react';
import { computeBandDelta, groupSessionsByPeriod } from '../../../core/scoring/progressSeries';
import type { SessionRecord } from '../../../core/storage/types';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { replayWithNewTwist } from '../../../state/debriefActions';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { useSessionStore } from '../../../state/sessionStore';
import { formatDate, formatNumber } from '../../utils/format';
import { formatClock } from '../../utils/formatClock';
import { formatUiError } from '../../utils/formatUiError';
import {
  formatTrackLabel,
  formatTrainingModeLabel,
  isRubyAstLanguage,
} from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { HistoryAudioStatus } from './HistoryAudioStatus';
import { HistoryCompare } from './HistoryCompare';
import { SegmentedControl } from '../ui/SegmentedControl';

const PAGE_SIZE = 20;

const GROUP_KEY = {
  today: 'uxProgress.history.groupToday',
  week: 'uxProgress.history.groupWeek',
  older: 'uxProgress.history.groupOlder',
} as const;

export interface LibraryHistoryPanelProps {
  visibleSessions: SessionRecord[];
}

/**
 * Session History panel inside `ReviewScreen` (`SPEC-UX-01` §4, `UX-NAV-38`, `UX-DBF-40`):
 * grouped by Today / This week / Older, filtered by language and mode, 20 sessions per page, a
 * band delta chip for audio-graded sessions only, and a "Nói lại" shortcut.
 */
export function LibraryHistoryPanel({ visibleSessions }: LibraryHistoryPanelProps) {
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  void customLanguageProfiles.length;
  const languageProfiles = languageRegistry.listProfiles();

  const [languageFilter, setLanguageFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [languageFilter, modeFilter]);

  const modesPresent = useMemo(
    () => Array.from(new Set(visibleSessions.map((session) => session.mode))),
    [visibleSessions],
  );

  const filteredSessions = useMemo(
    () =>
      visibleSessions.filter(
        (session) =>
          (languageFilter === 'all' || session.language === languageFilter) &&
          (modeFilter === 'all' || session.mode === modeFilter),
      ),
    [visibleSessions, languageFilter, modeFilter],
  );
  const pageSessions = useMemo(
    () => filteredSessions.slice(0, visibleCount),
    [filteredSessions, visibleCount],
  );
  const groups = useMemo(() => groupSessionsByPeriod(pageSessions), [pageSessions]);

  const handleViewPastDebrief = async (session: SessionRecord) => {
    setHistoryError(null);
    try {
      await useSessionStore.getState().viewPastSession(session);
      setActiveScreen('debrief');
    } catch (err) {
      setHistoryError(formatUiError(err));
    }
  };

  const handleReplay = async (session: SessionRecord) => {
    setHistoryError(null);
    try {
      // "Nói lại" repeats the same situation with the twist that was played (`UX-DBF-45`).
      const result = await replayWithNewTwist(session, { keepTwist: true });
      if (result !== 'started') {
        setHistoryError(t('uxProgress.history.retryFailed'));
      }
    } catch (err) {
      setHistoryError(formatUiError(err));
    }
  };

  const toggleCompare = (id: string) => {
    setCompareOpen(false);
    setCompareIds((ids) => {
      if (ids.includes(id)) {
        return ids.filter((item) => item !== id);
      }
      return ids.length >= 2 ? [ids[1]!, id] : [...ids, id];
    });
  };
  const compared = compareIds
    .map((id) => visibleSessions.find((session) => session.id === id))
    .filter((session): session is SessionRecord => session !== undefined)
    .sort((x, y) => x.createdAt - y.createdAt);

  const handleGoHome = () => {
    const sessionState = useSessionStore.getState().sessionState;
    if (sessionState === 'Debrief' || sessionState === 'ErrorFallback') {
      useSessionStore.getState().resetToIdle();
    }
    setActiveScreen('home');
  };

  const resetFilters = () => {
    setLanguageFilter('all');
    setModeFilter('all');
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
          <div className="flex flex-col items-start gap-2 sm:items-end">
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
            {modesPresent.length > 1 && (
              <SegmentedControl
                testId="history-mode-filter"
                ariaLabel={t('uxProgress.history.filterMode')}
                scrollable
                size="sm"
                value={modeFilter}
                onChange={setModeFilter}
                options={[
                  { value: 'all', label: t('uxProgress.history.allModes') },
                  ...modesPresent.map((mode) => ({
                    value: mode,
                    label: formatTrainingModeLabel(mode),
                  })),
                ]}
              />
            )}
          </div>
        )}
      </div>

      {compared.length === 2 && compareOpen && (
        <HistoryCompare
          sessions={[compared[0]!, compared[1]!]}
          onClose={() => setCompareOpen(false)}
        />
      )}
      {compareIds.length > 0 && (
        <div
          data-testid="history-compare-bar"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
        >
          <span role="status" className="text-[var(--text-secondary)]">
            {compared.length === 2
              ? t('uxProgress.history.compare.title')
              : t('uxProgress.history.compare.hint')}
          </span>
          <div className="flex items-center gap-2">
            {compared.length === 2 && (
              <button
                type="button"
                data-testid="history-compare-open"
                onClick={() => setCompareOpen(true)}
                className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)]"
              >
                {t('uxProgress.history.compare.toggleLabel')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCompareIds([]);
                setCompareOpen(false);
              }}
              className="lingo-press lingo-focusable min-h-11 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]"
            >
              {t('uxProgress.history.compare.close')}
            </button>
          </div>
        </div>
      )}

      {historyError && (
        <InlineAlert tone="danger" className="text-xs">
          {historyError}
        </InlineAlert>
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
            {t('uxProgress.history.goHome')}
          </button>
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
          <p className="text-sm text-[var(--text-secondary)]">{t('uxProgress.history.noMatch')}</p>
          <button
            type="button"
            onClick={resetFilters}
            className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
          >
            {t('uxProgress.history.reset')}
          </button>
        </div>
      ) : (
        <>
          {groups.map((group) => (
            <section
              key={group.id}
              data-testid={`history-group-${group.id}`}
              aria-labelledby={`history-group-${group.id}-title`}
              className="flex flex-col gap-2"
            >
              <h3
                id={`history-group-${group.id}-title`}
                className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
              >
                {t(GROUP_KEY[group.id])}
              </h3>
              <ul className="flex flex-col gap-3">
                {group.items.map((session) => {
                  const trustLevel = getEvaluationTrustLevel(session);
                  const band = session.evaluation?.overallBand;
                  const bandText =
                    trustLevel === 'audio' && band
                      ? t('screens.library.historyPanel.bandLabel', { band })
                      : trustLevel === 'estimated' && band
                        ? t('debriefTrust.bandEstimated', { band })
                        : t('debriefTrust.bandUnscored');
                  const isFallback = session.evaluationMode === 'text_fallback';
                  const delta = computeBandDelta(session, visibleSessions);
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
                            {formatTrackLabel(session.track)} ·{' '}
                            {formatTrainingModeLabel(session.mode)}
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
                          {delta !== null && (
                            <span
                              data-testid="history-band-delta"
                              aria-label={t(
                                delta > 0
                                  ? 'uxProgress.history.deltaUp'
                                  : delta < 0
                                    ? 'uxProgress.history.deltaDown'
                                    : 'uxProgress.history.deltaSame',
                                { value: formatNumber(Math.abs(delta)) },
                              )}
                              className="rounded-md border border-[var(--border-chip)] px-2 py-0.5 tabular-nums font-semibold text-[var(--text-primary)]"
                            >
                              {delta > 0 ? '▲ +' : delta < 0 ? '▼ −' : '= '}
                              {formatNumber(Math.abs(delta))}
                            </span>
                          )}
                          <HistoryAudioStatus session={session} />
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

                        <h4
                          lang={session.language}
                          className="text-sm font-semibold text-[var(--text-primary)]"
                        >
                          {isRubyAstLanguage(languageRegistry, session.language) ? (
                            <RubyText text={session.topicTitle} />
                          ) : (
                            session.topicTitle
                          )}
                        </h4>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                          <span>
                            {formatDate(session.createdAt, {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('screens.library.historyPanel.activeSpeaking', {
                              time: formatClock(session.activeSpeakingSec),
                            })}
                          </span>
                        </div>
                      </div>

                      <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row">
                        <label className="lingo-focusable min-h-11 inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-2 py-2 text-xs font-semibold text-[var(--text-secondary)]">
                          <input
                            type="checkbox"
                            data-testid={`history-compare-check-${session.id}`}
                            checked={compareIds.includes(session.id)}
                            onChange={() => toggleCompare(session.id)}
                            aria-label={t('uxProgress.history.compare.toggle', {
                              topic: session.topicTitle.replace(/[{}|]/g, ''),
                            })}
                            className="h-4 w-4"
                          />
                          {t('uxProgress.history.compare.toggleLabel')}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            void handleViewPastDebrief(session);
                          }}
                          className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] sm:w-auto"
                        >
                          {t('screens.library.historyPanel.viewDebrief')}
                        </button>
                        <button
                          type="button"
                          data-testid="history-replay-btn"
                          aria-label={t('uxProgress.history.retryAria', {
                            topic: session.topicTitle.replace(/[{}|]/g, ''),
                          })}
                          onClick={() => {
                            void handleReplay(session);
                          }}
                          className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:w-auto"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('uxProgress.history.retry')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          <div className="flex flex-col items-center gap-2">
            <p role="status" className="text-xs tabular-nums text-[var(--text-secondary)]">
              {t('uxProgress.history.shown', {
                shown: pageSessions.length,
                total: filteredSessions.length,
              })}
            </p>
            {pageSessions.length < filteredSessions.length && (
              <button
                type="button"
                data-testid="history-load-more"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--surface-control-hover)]"
              >
                {t('uxProgress.history.loadMore')}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
