import {
  ArrowRight,
  CheckCircle2,
  Download,
  Flame,
  Play,
  ShieldAlert,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import { isMistakeDue, isPhonologicalMistakeCategory } from '../../core/scoring/MistakeBankManager';
import type { MistakeCategory } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import { isRubyAstLanguage, speakSampleWithBrowserTts } from '../utils/languageHelpers';
import { getMistakeCategoryLabel } from '../utils/mistakeLabels';
import { RubyText } from './RubyText';
import { SelectField } from './ui/SelectField';

type LanguageFilter = string;
type StatusFilter = 'all' | 'due' | 'open' | 'resolved';

const ALL_MISTAKE_CATEGORIES: ReadonlyArray<MistakeCategory> = [
  'ending_sound',
  'tone',
  'pitch_mora',
  'particle',
  'honorifics',
  'grammar_tense',
  'word_choice',
  'fluency_filler',
];

export interface MistakeBankPanelProps {
  onOpenKeyVault?: () => void;
}

/**
 * Mistake Bank management panel (`SPEC-UX-01` §4).
 * Filters by language, due/resolution status, and category; supports TTS & smart drill dispatch;
 * and deletes via accessible 2-step confirmation (zero native `window.confirm`).
 */
export function MistakeBankPanel({ onOpenKeyVault }: MistakeBankPanelProps = {}) {
  const mistakes = useAppStore((s) => s.mistakes);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const deleteMistake = useAppStore((s) => s.deleteMistake);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  void customLanguageProfiles.length;
  const languageProfiles = languageRegistry.listProfiles();
  const hasActiveKey = apiKeys.some((item) => item.id === activeKeyId || item.isActive);

  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<MistakeCategory | 'all'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const confirmCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (confirmDeleteId) {
      confirmCancelBtnRef.current?.focus();
    }
  }, [confirmDeleteId]);

  const activeMistakes = useMemo(() => mistakes.filter((m) => m.deletedAt == null), [mistakes]);

  const availableCategories = useMemo(() => {
    const present = new Set<MistakeCategory>(activeMistakes.map((m) => m.category));
    return ALL_MISTAKE_CATEGORIES.filter((cat) => present.has(cat));
  }, [activeMistakes]);

  const filteredMistakes = useMemo(
    () =>
      activeMistakes.filter((item) => {
        if (languageFilter !== 'all' && item.language !== languageFilter) {
          return false;
        }
        if (statusFilter === 'due' && !isMistakeDue(item)) {
          return false;
        }
        if (
          (statusFilter === 'open' || statusFilter === 'resolved') &&
          item.status !== statusFilter
        ) {
          return false;
        }
        if (categoryFilter !== 'all' && item.category !== categoryFilter) {
          return false;
        }
        return true;
      }),
    [activeMistakes, languageFilter, statusFilter, categoryFilter],
  );

  const handleConfirmDelete = async (id: string) => {
    if (deletingId !== null) {
      return;
    }
    setDeleteError(null);
    setDeletingId(id);
    try {
      await deleteMistake(id);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(formatUiError(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportAnkiCsv = async () => {
    setDeleteError(null);
    setExportNotice(null);
    try {
      const [{ exportMistakesToAnkiCsv }, { exportDownloadFile }] = await Promise.all([
        import('../../core/storage/AnkiCsvExporter'),
        import('../utils/exportFile'),
      ]);
      const csv = exportMistakesToAnkiCsv(filteredMistakes);
      const filename = `lingo-live-mistakes-${languageFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
      await exportDownloadFile(csv, filename, 'text/csv;charset=utf-8');
      setExportNotice(t('components.mistakeBankPanel.exportAnkiSuccess', { filename }));
    } catch (err) {
      setDeleteError(formatUiError(err));
    }
  };

  const handleGoHomeToPractice = () => {
    const sessionState = useSessionStore.getState().sessionState;
    if (sessionState === 'Debrief' || sessionState === 'ErrorFallback') {
      useSessionStore.getState().resetToIdle();
    }
    setActiveScreen('home');
  };

  const handleResetFilters = () => {
    setLanguageFilter('all');
    setStatusFilter('all');
    setCategoryFilter('all');
  };

  return (
    <section
      aria-label={t('components.mistakeBankPanel.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('components.mistakeBankPanel.title')}
          </h2>

          <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
            <SelectField
              aria-label={t('components.mistakeBankPanel.languageFilterLabel')}
              wrapperClassName="w-full sm:w-auto sm:min-w-[184px]"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value as LanguageFilter)}
            >
              <option value="all">{t('components.mistakeBankPanel.languageAll')}</option>
              {languageProfiles.map((profile) => (
                <option key={profile.code} value={profile.code}>
                  Ngôn ngữ: {profile.code.toUpperCase()}
                </option>
              ))}
            </SelectField>

            {activeMistakes.length > 0 && (
              <button
                type="button"
                data-testid="export-anki-mistakes-btn"
                disabled={filteredMistakes.length === 0}
                onClick={() => void handleExportAnkiCsv()}
                className="lingo-press lingo-focusable h-11 inline-flex w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('components.mistakeBankPanel.exportAnkiCsv')}</span>
              </button>
            )}
          </div>
        </div>

        {activeMistakes.length > 0 && (
          <div className="grid w-full grid-cols-2 gap-1 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] p-1 sm:inline-grid sm:w-auto sm:grid-cols-4">
            {(
              [
                ['all', t('components.mistakeBankPanel.filterAll')],
                ['due', 'Đến hạn ôn'],
                ['open', t('components.mistakeBankPanel.filterOpen')],
                ['resolved', t('components.mistakeBankPanel.filterResolved')],
              ] as const
            ).map(([value, label]) => {
              const active = statusFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(value)}
                  className={`lingo-press lingo-focusable min-h-11 min-w-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium sm:min-h-10 ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {availableCategories.length > 1 && (
        <div
          role="group"
          aria-label="Lọc theo nhóm lỗi"
          className="no-scrollbar scroll-fade-x flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap"
        >
          <button
            type="button"
            aria-pressed={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`lingo-press lingo-focusable min-h-9 shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium ${
              categoryFilter === 'all'
                ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Tất cả nhóm lỗi
          </button>
          {availableCategories.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(cat)}
                className={`lingo-press lingo-focusable min-h-9 shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  active
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                    : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {getMistakeCategoryLabel(cat)}
              </button>
            );
          })}
        </div>
      )}

      {exportNotice && (
        <p role="status" className="text-xs font-medium text-[var(--state-success)]">
          {exportNotice}
        </p>
      )}

      {deleteError && (
        <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
          {deleteError}
        </p>
      )}

      {activeMistakes.length === 0 ? (
        <div className="flex flex-col items-center gap-3.5 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[linear-gradient(165deg,var(--tint-wait-bg)_0%,var(--bg-elevated)_48%,var(--bg-surface)_100%)] p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tint-wait-bg)] text-[var(--state-waiting)] ring-1 ring-[var(--state-waiting)]/25">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="flex max-w-md flex-col gap-1">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Sổ lỗi sai đang trống sạch
            </p>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {t('components.mistakeBankPanel.empty')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleGoHomeToPractice}
            className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]"
          >
            {t('components.mistakeBankPanel.emptyCta')}
          </button>
        </div>
      ) : filteredMistakes.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.mistakeBankPanel.noMatchFilter')}
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredMistakes.map((mistake) => {
            const categoryLabel = getMistakeCategoryLabel(mistake.category);
            const isConfirming = confirmDeleteId === mistake.id;
            const isResolved = mistake.status === 'resolved';
            const isDue = isMistakeDue(mistake);
            const isRubyAst = isRubyAstLanguage(languageRegistry, mistake.language);
            const bcp47 = languageRegistry.getProfile(mistake.language)?.bcp47 ?? mistake.language;
            const spokenSample = (
              isRubyAst
                ? stripJaRubyAnnotations(mistake.correctedUtterance)
                : mistake.correctedUtterance
            ).trim();
            const clampedResolved = Math.max(0, Math.min(3, mistake.resolvedCount));

            return (
              <li
                key={mistake.id}
                className={`lingo-card-hover flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 ${
                  isDue ? 'border-l-4 border-l-[var(--state-waiting)]' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase text-[var(--accent-text)]">
                      {mistake.language}
                    </span>
                    <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                      {categoryLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                        isResolved
                          ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {isResolved ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Flame className="h-3 w-3 text-[var(--state-waiting)]" aria-hidden="true" />
                      )}
                      <span>
                        {t('components.mistakeBankPanel.resolvedProgress', {
                          count: mistake.resolvedCount,
                        })}
                      </span>
                    </span>
                    <div
                      className="flex items-center gap-1"
                      aria-hidden="true"
                      title={`${clampedResolved}/3`}
                    >
                      {[0, 1, 2].map((seg) => (
                        <span
                          key={seg}
                          className={`h-1.5 w-4 rounded-full ${
                            seg < clampedResolved
                              ? 'bg-[var(--state-success)]'
                              : 'bg-[var(--bg-recessed)]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="tabular-nums text-xs text-[var(--text-secondary)]">
                      {t('components.mistakeBankPanel.occurrencesCount', {
                        count: mistake.occurrences,
                      })}
                    </span>
                    {(mistake.drillCount ?? 0) > 0 && (
                      <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs text-[var(--text-secondary)]">
                        Đã drill {mistake.drillCount} lần
                      </span>
                    )}
                    {isMistakeDue(mistake) ? (
                      <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]">
                        Đến hạn ôn
                      </span>
                    ) : mistake.dueAt ? (
                      <span className="rounded-md bg-[var(--tint-success-bg)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--state-success)]">
                        Ôn lại sau{' '}
                        {Math.max(1, Math.ceil((mistake.dueAt - Date.now()) / 86_400_000))} ngày
                      </span>
                    ) : null}
                  </div>

                  <div className="grid w-full grid-cols-2 gap-2 border-t border-[var(--border-subtle)]/70 pt-2.5 sm:flex sm:w-auto sm:border-t-0 sm:pt-0">
                    {spokenSample && (
                      <button
                        type="button"
                        onClick={() => speakSampleWithBrowserTts(spokenSample, bcp47)}
                        className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('components.warmupCard.listenSample')}</span>
                      </button>
                    )}

                    {!isResolved && (
                      <button
                        type="button"
                        data-testid={`mistake-retry-drill-${mistake.id}`}
                        onClick={() => {
                          if (!hasActiveKey) {
                            setDeleteError(
                              'Vui lòng thêm Gemini API key hoạt động trong Key Vault trước khi luyện nói sửa lỗi.',
                            );
                            onOpenKeyVault?.();
                            return;
                          }
                          const targetSentences = [mistake.correctedUtterance]
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const drillMode = isPhonologicalMistakeCategory(mistake.category)
                            ? 'pronunciation'
                            : 'coach';
                          void useSessionStore.getState().startSession({
                            language: mistake.language,
                            mode: drillMode,
                            targetMistakeIds: [mistake.id],
                            ...(targetSentences.length > 0 ? { targetSentences } : {}),
                          });
                          setActiveScreen('stage');
                        }}
                        className="lingo-press lingo-focusable col-span-2 min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] sm:col-span-1"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Luyện nói sửa lỗi này</span>
                      </button>
                    )}

                    {!isConfirming && (
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteId(mistake.id);
                        }}
                        className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('components.mistakeBankPanel.deleteBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>

                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {isRubyAst ? (
                    <RubyText text={mistake.patternSummary} lang={mistake.language} />
                  ) : (
                    mistake.patternSummary
                  )}
                </h3>

                <div
                  lang={mistake.language}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                >
                  <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
                    {isRubyAst ? <RubyText text={mistake.userUtterance} /> : mistake.userUtterance}
                  </del>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[var(--state-success)]">
                    {isRubyAst ? (
                      <RubyText text={mistake.correctedUtterance} />
                    ) : (
                      mistake.correctedUtterance
                    )}
                  </span>
                </div>

                <p className="text-xs text-[var(--text-secondary)]">{mistake.explanationVi}</p>

                {isConfirming && (
                  <div
                    role="alertdialog"
                    aria-label={t('components.mistakeBankPanel.deleteConfirm')}
                    className="lingo-panel-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-[var(--state-recording)]">
                      {t('components.mistakeBankPanel.deleteConfirm')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          void handleConfirmDelete(mistake.id);
                        }}
                        className="lingo-press lingo-focusable min-h-11 rounded-lg bg-[var(--state-recording-btn)] px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('components.mistakeBankPanel.confirmDeleteBtn')}
                      </button>
                      <button
                        ref={confirmCancelBtnRef}
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteId(null);
                        }}
                        className="lingo-press lingo-focusable min-h-11 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('components.mistakeBankPanel.cancelDeleteBtn')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
