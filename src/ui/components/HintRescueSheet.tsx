import { ChevronDown, ChevronUp, Gauge, Lightbulb, RotateCcw } from 'lucide-react';
import { selectTopInjectedMistakes } from '../../core/scoring/MistakeBankManager';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { getPhoneticsLangAttr, isRubyAstLanguage } from '../utils/languageHelpers';
import { RubyText } from './RubyText';

export interface HintRescueSheetProps {
  isOpen: boolean;
  onToggle: () => void;
  hideTemplates?: boolean;
  hideSlowModeToggle?: boolean;
}

/**
 * Instant (`< 50ms`, zero REST wait) rescue hints, A0 guided templates, top Mistake Bank reminders,
 * Slow Mode (`0.85x / 1.0x`) toggle, and Slow Repeat (`R`) trigger (`SPEC-UX-01` §4, `TC-15..16`).
 */
export function HintRescueSheet({
  isOpen,
  onToggle,
  hideTemplates = false,
  hideSlowModeToggle = false,
}: HintRescueSheetProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeMode = useSessionStore((s) => s.activeMode);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeScenario = useSessionStore((s) => s.activeScenario);
  const slowModeRate = useSessionStore((s) => s.slowModeRate);
  const toggleSlowModeRate = useSessionStore((s) => s.toggleSlowModeRate);
  const requestSlowRepeat = useSessionStore((s) => s.requestSlowRepeat);

  const mistakes = useAppStore((s) => s.mistakes);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const injectedMistakes = selectTopInjectedMistakes(mistakes, activeLanguage, 2);
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);

  const staticHints = activeScenario?.staticHints ?? [];
  const templates = hideTemplates ? [] : (activeScenario?.templates ?? []);
  const isSlowRepeatDisabled = sessionState !== 'Ready' || activeMode === 'exam_sim';

  return (
    <section
      aria-label={t('components.hintRescueSheet.title')}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={onToggle}
          className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
        >
          <Lightbulb className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
          <span>
            {isOpen
              ? t('components.hintRescueSheet.closeLabel')
              : t('components.hintRescueSheet.collapsedLabel')}
          </span>
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {!hideSlowModeToggle && (
            <button
              type="button"
              onClick={() => {
                void toggleSlowModeRate();
              }}
              aria-pressed={slowModeRate === 0.85}
              className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                slowModeRate === 0.85
                  ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t('components.hintRescueSheet.slowModeLabel')} (0.85x / 1.0x):{' '}
                <strong>{slowModeRate === 0.85 ? '0.85x' : '1.0x'}</strong>
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={isSlowRepeatDisabled}
            onClick={() => requestSlowRepeat()}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.hintRescueSheet.slowRepeatBtn')}</span>
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-24 max-sm:z-40 max-sm:mb-6 max-sm:max-h-[55vh] max-sm:overflow-y-auto max-sm:rounded-t-2xl max-sm:border max-sm:border-[var(--border-subtle)] max-sm:bg-[var(--bg-surface)] max-sm:p-4 max-sm:shadow-2xl">
          {staticHints.length === 0 && templates.length === 0 && injectedMistakes.length === 0 && (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('components.hintRescueSheet.emptyHints')}
            </p>
          )}

          {staticHints.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t('components.hintRescueSheet.staticHintsTab')}
              </h3>
              <ul className="list-disc space-y-1 ps-5 text-sm text-[var(--text-primary)]">
                {staticHints.map((hint, idx) => (
                  <li key={`hint-${idx}`}>
                    {isRubyAst ? <RubyText text={hint} lang={activeLanguage} /> : hint}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {templates.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t('components.hintRescueSheet.templatesTab')}
              </h3>
              <ul className="flex flex-col gap-2">
                {templates.map((tpl, idx) => (
                  <li
                    key={`tpl-${idx}`}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                  >
                    <p
                      lang={activeLanguage}
                      className="text-sm font-medium text-[var(--text-primary)]"
                    >
                      {isRubyAst ? (
                        <RubyText text={tpl.pattern} lang={activeLanguage} />
                      ) : (
                        tpl.pattern
                      )}
                    </p>
                    {tpl.phonetics && (
                      <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
                        {tpl.phonetics}
                      </p>
                    )}
                    <p className="text-xs text-[var(--state-success)]">{tpl.hintVi}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {injectedMistakes.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--state-waiting)]">
                {t('components.hintRescueSheet.mistakesTitle')}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {injectedMistakes.map((mistake) => (
                  <li
                    key={mistake.id}
                    className="rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-2.5 text-xs"
                  >
                    <p className="font-semibold text-[var(--text-primary)]">
                      {isRubyAst ? (
                        <RubyText text={mistake.patternSummary} lang={activeLanguage} />
                      ) : (
                        mistake.patternSummary
                      )}
                    </p>
                    <p lang={activeLanguage} className="text-[var(--state-success)]">
                      {isRubyAst ? (
                        <RubyText text={mistake.correctedUtterance} lang={activeLanguage} />
                      ) : (
                        mistake.correctedUtterance
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
