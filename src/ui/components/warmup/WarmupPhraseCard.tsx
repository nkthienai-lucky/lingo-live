import '../../../locales/lazy/components';
import { Bookmark, Check, Eye, Volume2 } from 'lucide-react';
import '../../../locales/lazy/onboarding';
import { romanizeKoreanWithRules } from '../../../core/languages/KoRomanizer';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import type { LanguageCode, WarmupPhrase } from '../../../core/storage/types';
import { t } from '../../../locales';
import { RubyText } from '../RubyText';

export interface WarmupPhraseCardProps {
  item: WarmupPhrase;
  language: LanguageCode;
  isRubyAst: boolean;
  phoneticsLangAttr: string | undefined;
  /** Phonetics fetched for this phrase when the pack has none. */
  autoPhonetics: string | undefined;
  isPinned: boolean;
  isActiveSpoken: boolean;
  /** Active-recall mode and the phrase has not been revealed yet. */
  isMasked: boolean;
  onLookup: (phrase: string) => void;
  onListen: (phraseKey: string, spokenPlain: string) => void;
  onPin: (item: WarmupPhrase) => void;
  onReveal: (phraseKey: string) => void;
}

/** One Warm-up phrase: L2 text (tap = lookup), phonetics, meaning, example and listen/pin actions. */
export function WarmupPhraseCard({
  item,
  language: resolvedLanguage,
  isRubyAst,
  phoneticsLangAttr,
  autoPhonetics,
  isPinned,
  isActiveSpoken,
  isMasked,
  onLookup,
  onListen,
  onPin,
  onReveal,
}: WarmupPhraseCardProps) {
  const spokenPlain = isRubyAst ? stripJaRubyAnnotations(item.phrase) : item.phrase;
  const koPhonology = resolvedLanguage === 'ko' ? romanizeKoreanWithRules(item.phrase) : null;
  const resolvedPhonetics =
    item.phonetics ??
    autoPhonetics ??
    (koPhonology && koPhonology.romanized !== item.phrase ? koPhonology.romanized : undefined);
  const koRules = koPhonology?.rules ?? [];
  return (
    <li
      data-active={isActiveSpoken || undefined}
      className={`lingo-card-hover flex h-full flex-col justify-between gap-3.5 rounded-2xl border-[length:var(--border-sticker)] p-4 sm:p-4.5 ${
        isActiveSpoken
          ? 'border-[var(--accent-strong)] bg-[var(--tint-brand-bg)] [box-shadow:var(--shadow-sticker-lg)]'
          : 'border-[var(--sticker-border-color)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-sticker)]'
      }`}
    >
      <div className="flex flex-col gap-1.5">
        {isMasked ? (
          <span
            lang={resolvedLanguage}
            aria-hidden="true"
            className="select-none text-base font-semibold leading-snug text-[var(--text-primary)] opacity-60 blur-sm transition-[filter,opacity] duration-200"
          >
            {isRubyAst ? <RubyText text={item.phrase} lang={resolvedLanguage} /> : item.phrase}
          </span>
        ) : (
          <button
            type="button"
            lang={resolvedLanguage}
            title={t('uxOnboarding.warmup.lookupHint')}
            onClick={() => onLookup(spokenPlain)}
            className="lingo-focusable inline cursor-pointer self-start rounded text-left text-base font-semibold leading-snug text-[var(--text-primary)] decoration-dotted underline-offset-4 hover:text-[var(--accent-text)] hover:underline"
          >
            {isRubyAst ? <RubyText text={item.phrase} lang={resolvedLanguage} /> : item.phrase}
          </button>
        )}
        {resolvedPhonetics && (
          <span
            lang={phoneticsLangAttr}
            aria-hidden={isMasked || undefined}
            className={`text-xs text-[var(--text-secondary)] transition-[filter,opacity] duration-200 ${
              isMasked ? 'blur-sm opacity-60 select-none' : 'opacity-100'
            }`}
          >
            {resolvedPhonetics}
          </span>
        )}
        {koRules.length > 0 && (
          <div
            data-testid="warmup-ko-rules"
            aria-hidden={isMasked || undefined}
            className={`flex flex-wrap gap-1 pt-0.5 transition-[filter,opacity] duration-200 ${
              isMasked ? 'blur-sm opacity-60 select-none' : 'opacity-100'
            }`}
          >
            {koRules.map((note) => (
              <span
                key={note.rule}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-2xs font-medium text-[var(--accent-text)]"
              >
                {note.labelVi}
              </span>
            ))}
          </div>
        )}
        <p className="text-sm font-medium text-[var(--state-success)]">{item.meaningVi}</p>
        {item.example && (
          <p
            lang={resolvedLanguage}
            aria-hidden={isMasked || undefined}
            className={`text-xs italic text-[var(--text-secondary)] transition-[filter,opacity] duration-200 ${
              isMasked ? 'blur-sm opacity-60 select-none' : 'opacity-100'
            }`}
          >
            {isRubyAst ? <RubyText text={item.example} lang={resolvedLanguage} /> : item.example}
          </p>
        )}
      </div>

      <div className="mt-auto grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-label={`${t('components.warmupCard.listenSample')}: ${spokenPlain}`}
          onClick={() => onListen(item.phrase, spokenPlain)}
          className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 px-2 py-1.5 text-xs font-bold ${
            isActiveSpoken
              ? 'border-[var(--sticker-border-color)] bg-[var(--ink)] text-[var(--on-ink)]'
              : 'border-[var(--sticker-border-color)] bg-[var(--highlight)] text-[var(--ink)] hover:[box-shadow:var(--shadow-sticker)]'
          }`}
        >
          <Volume2
            className={`h-3.5 w-3.5 shrink-0 ${isActiveSpoken ? 'animate-pulse motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          <span>{t('components.warmupCard.listenSample')}</span>
        </button>

        <button
          type="button"
          disabled={isPinned}
          onClick={() => onPin(item)}
          className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]"
        >
          {isPinned ? (
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isPinned ? t('uxOnboarding.warmup.pinnedLabel') : t('uxOnboarding.warmup.pin')}
          </span>
        </button>

        {isMasked && (
          <button
            type="button"
            onClick={() => onReveal(item.phrase)}
            className="lingo-press lingo-focusable col-span-2 min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxOnboarding.warmup.showPhrase')}</span>
          </button>
        )}
      </div>
    </li>
  );
}
