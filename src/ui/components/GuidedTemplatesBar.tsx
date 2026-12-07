import { BookOpenCheck, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import {
  getLanguagePhoneticsMode,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
  speakSampleWithBrowserTts,
} from '../utils/languageHelpers';
import { RubyText } from './RubyText';

/**
 * Lazy-loaded Beginner `A0→A1` Vietnamese scaffolding bar (`BR-08`, `TC-30`).
 * Renders scenario `templates[]` with Vietnamese `hintVi`, `<RubyText>` or Romanization/Pinyin,
 * and click-to-focus / browser-TTS audio aid without polluting AI target-language output.
 */
export function GuidedTemplatesBar() {
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeScenario = useSessionStore((s) => s.activeScenario);
  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const [phoneticsByIdx, setPhoneticsByIdx] = useState<Record<number, string>>({});

  const templates = activeScenario?.templates ?? [];
  const phoneticsMode = getLanguagePhoneticsMode(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const bcp47 = languageRegistry.getProfile(activeLanguage)?.bcp47 ?? 'en-US';

  useEffect(() => {
    setPhoneticsByIdx({});
    setFocusedIdx(null);
  }, [activeScenario?.id, activeLanguage]);

  useEffect(() => {
    if (
      templates.length === 0 ||
      (phoneticsMode !== 'hangul_rr' && phoneticsMode !== 'pinyin_lazy')
    ) {
      return;
    }
    let cancelled = false;
    templates.forEach((tpl, idx) => {
      if (tpl.phonetics) {
        return;
      }
      void languageRegistry
        .getPhonetics(activeLanguage, tpl.pattern)
        .then((res) => {
          if (!cancelled && res) {
            setPhoneticsByIdx((prev) => ({ ...prev, [idx]: res }));
          }
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [activeLanguage, languageRegistry, phoneticsMode, templates]);

  if (templates.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={t('components.guidedTemplatesBar.title')}
      className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex items-center gap-2">
        <BookOpenCheck className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-text)]">
          {t('components.guidedTemplatesBar.title')}
        </h2>
      </div>

      <ul className="flex flex-col gap-2">
        {templates.map((tpl, idx) => {
          const isFocused = focusedIdx === idx;
          const resolvedPhonetics = tpl.phonetics ?? phoneticsByIdx[idx];
          const spokenPlain = isRubyAst ? stripJaRubyAnnotations(tpl.pattern) : tpl.pattern;

          return (
            <li key={`${idx}-${tpl.pattern.slice(0, 16)}`}>
              <div
                className={`flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3 transition-colors ${
                  isFocused
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setFocusedIdx(isFocused ? null : idx)}
                  aria-pressed={isFocused}
                  className="min-h-11 flex flex-1 flex-col gap-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  <span
                    lang={activeLanguage}
                    className="text-sm font-medium text-[var(--text-primary)]"
                  >
                    {isRubyAst ? (
                      <RubyText text={tpl.pattern} lang={activeLanguage} />
                    ) : (
                      tpl.pattern
                    )}
                  </span>
                  {isFocused && (
                    <span className="inline-flex w-fit rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                      {t('components.guidedTemplatesBar.activeFocus')}
                    </span>
                  )}
                  {resolvedPhonetics && (
                    <span lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
                      {resolvedPhonetics}
                    </span>
                  )}
                  <span className="text-xs font-medium text-[var(--state-success)]">
                    {tpl.hintVi}
                  </span>
                </button>

                <button
                  type="button"
                  aria-label={`${t('components.guidedTemplatesBar.listenBtn')}: ${spokenPlain}`}
                  onClick={() => {
                    setFocusedIdx(idx);
                    speakSampleWithBrowserTts(spokenPlain, bcp47);
                  }}
                  className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('components.guidedTemplatesBar.listenBtn')}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default GuidedTemplatesBar;
