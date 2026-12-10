import '../../../locales/lazy/components';
import { Bookmark, Check, Sparkles, Volume2 } from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { FALLBACK_SPEECH_BCP47 } from '../../utils/format';
import { useEffect, useMemo, useState } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { t } from '../../../locales';
import { formatUiError } from '../../utils/formatUiError';
import {
  getLanguagePhoneticsMode,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
  speakSampleWithBrowserTts,
} from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

const RECAST_REGEX = /\[RECAST:\s*([^\]]+)\]/gi;

interface LatestRecast {
  sentence: string;
  contextSentence: string;
}

function extractLatestRecastFromTurns(
  turns: ReadonlyArray<{ speaker: 'user' | 'ai'; text: string }>,
): LatestRecast | null {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (turn.speaker !== 'ai') {
      continue;
    }
    const matches: string[] = [];
    const mainText = turn.text
      .replace(RECAST_REGEX, (_match, inner: string) => {
        const cleaned = inner.trim();
        if (cleaned.length > 0) {
          matches.push(cleaned);
        }
        return '';
      })
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (matches.length > 0) {
      return {
        sentence: matches[matches.length - 1]!,
        contextSentence: mainText,
      };
    }
  }
  return null;
}

/**
 * Lazy-loaded Stage spotlight card for `coach` mode (`M4`):
 * surfaces the latest `[RECAST: ...]` sentence in an emerald card with `[Nghe mẫu]`
 * and `[Ghim]` controls plus a repetition prompt.
 */
export function CoachRecastSpotlight() {
  const activeMode = useSessionStore((s) => s.activeMode);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const turns = useSessionStore((s) => s.turns);

  const phrasebook = useAppStore((s) => s.phrasebook);
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [resolvedPhonetics, setResolvedPhonetics] = useState<string | undefined>(undefined);
  const [pinError, setPinError] = useState<string | null>(null);
  const [isPinning, setIsPinning] = useState(false);

  const latestRecast = useMemo(() => extractLatestRecastFromTurns(turns), [turns]);
  const recastSentence = latestRecast?.sentence ?? '';

  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const phoneticsMode = getLanguagePhoneticsMode(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const needsLazyPhonetics = phoneticsMode === 'pinyin_lazy' || phoneticsMode === 'hangul_rr';
  const bcp47 = languageRegistry.getProfile(activeLanguage)?.bcp47 ?? FALLBACK_SPEECH_BCP47;

  useEffect(() => {
    setPinError(null);
    setResolvedPhonetics(undefined);
    if (!recastSentence || !needsLazyPhonetics || !languageRegistry.has(activeLanguage)) {
      return;
    }
    let cancelled = false;
    void languageRegistry
      .getPhonetics(activeLanguage, recastSentence)
      .then((res) => {
        if (!cancelled && res) {
          setResolvedPhonetics(res);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeLanguage, languageRegistry, needsLazyPhonetics, recastSentence]);

  if (activeMode !== 'coach' || !latestRecast) {
    return null;
  }

  const normalizedKey = stripJaRubyAnnotations(recastSentence).trim().toLowerCase();
  const isPinned = phrasebook.some(
    (entry) =>
      !entry.deletedAt &&
      entry.language === activeLanguage &&
      stripJaRubyAnnotations(entry.phrase).trim().toLowerCase() === normalizedKey,
  );
  const spokenPlain = isRubyAst ? stripJaRubyAnnotations(recastSentence) : recastSentence;

  const handleListen = () => {
    speakSampleWithBrowserTts(spokenPlain, bcp47);
  };

  const handlePin = async () => {
    if (isPinned || isPinning) {
      return;
    }
    setPinError(null);
    setIsPinning(true);
    try {
      await pinPhrase({
        language: activeLanguage,
        phrase: recastSentence,
        ...(resolvedPhonetics ? { phonetics: resolvedPhonetics } : {}),
        meaningVi: t('components.coachRecast.pinnedMeaning'),
        ...(latestRecast.contextSentence ? { contextNote: latestRecast.contextSentence } : {}),
      });
    } catch (err) {
      setPinError(formatUiError(err));
    } finally {
      setIsPinning(false);
    }
  };

  return (
    <section
      aria-label={t('components.coachRecast.regionLabel')}
      data-testid="coach-recast-spotlight"
      className="flex flex-col gap-2.5 rounded-2xl border border-[var(--state-success)] bg-[var(--tint-success-bg)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--state-success)]">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('components.coachRecast.title')}</span>
        </div>

        <span className="rounded-full border border-[var(--state-success)]/40 bg-[var(--bg-surface)] px-2.5 py-0.5 text-2xs font-semibold text-[var(--state-success)]">
          {t('components.coachRecast.repeatHint')}
        </span>
      </div>

      <p lang={activeLanguage} className="text-base font-semibold text-[var(--text-primary)]">
        {isRubyAst ? <RubyText text={recastSentence} lang={activeLanguage} /> : recastSentence}
      </p>

      {resolvedPhonetics && (
        <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
          {resolvedPhonetics}
        </p>
      )}

      {pinError && (
        <InlineAlert tone="danger" className="text-xs">
          {pinError}
        </InlineAlert>
      )}

      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
        <button
          type="button"
          data-testid="coach-recast-listen-btn"
          onClick={handleListen}
          className="min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] lingo-focusable sm:w-auto"
        >
          <Volume2 className="h-3.5 w-3.5 text-[var(--state-success)]" aria-hidden="true" />
          <span>{t('components.coachRecast.listenSample')}</span>
        </button>

        <button
          type="button"
          data-testid="coach-recast-pin-btn"
          disabled={isPinned || isPinning}
          onClick={() => {
            void handlePin();
          }}
          className="min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] lingo-focusable disabled:border-[var(--state-success)] disabled:text-[var(--state-success)] sm:w-auto"
        >
          {isPinned ? (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {isPinned ? t('components.coachRecast.pinned') : t('components.coachRecast.pin')}
          </span>
        </button>
      </div>
    </section>
  );
}

export default CoachRecastSpotlight;
