import '../../../locales/lazy/components';
import { Bookmark, Check, Volume2 } from 'lucide-react';
import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { usePinPhrase } from '../../hooks/usePinPhrase';
import { RubyText } from '../RubyText';
import { speakSample } from './playback/tts';
import '../../../locales/lazy/uxReview';

interface RewriteCardProps {
  pinKey: string;
  label: string;
  labelClass: string;
  text: string;
  language: SessionRecord['language'];
  bcp47: string;
  isRubyAst: boolean;
  pin: ReturnType<typeof usePinPhrase>;
}

function RewriteCard({
  pinKey,
  label,
  labelClass,
  text,
  language,
  bcp47,
  isRubyAst,
  pin,
}: RewriteCardProps) {
  const pinned = pin.isPinned(text);
  const button =
    'lingo-press lingo-focusable min-h-9 max-sm:min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]';
  return (
    <div className="lingo-card-hover rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`text-xs font-medium ${labelClass}`}>{label}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => speakSample({ text, bcp47, stripRuby: isRubyAst })}
            className={button}
          >
            <Volume2 className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('uxReview.coaching.listenSample')}</span>
          </button>
          <button
            type="button"
            disabled={pinned || pin.pinningKey === pinKey}
            onClick={() =>
              void pin.pin(pinKey, {
                phrase: text,
                meaningVi: label,
                contextNote: 'Daily Voice Diary',
              })
            }
            className={`${button} disabled:border-[var(--state-success)] disabled:bg-[var(--tint-success-bg)] disabled:text-[var(--state-success)]`}
          >
            {pinned ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{t(pinned ? 'uxReview.coaching.pinned' : 'uxReview.coaching.pin')}</span>
          </button>
        </div>
      </div>
      <p lang={language} className="mt-1 text-sm text-[var(--text-primary)]">
        {isRubyAst ? <RubyText text={text} lang={language} /> : text}
      </p>
    </div>
  );
}

export interface ModeDiaryRewritesProps {
  session: SessionRecord;
  bcp47: string;
  isRubyAst: boolean;
}

/** Voice Diary: natural and +1 band rewrites with listen and pin (shared `usePinPhrase`). */
export function ModeDiaryRewrites({ session, bcp47, isRubyAst }: ModeDiaryRewritesProps) {
  const pin = usePinPhrase(session.language);
  const evaluation = session.evaluation;
  const natural = evaluation?.diaryNaturalRewrite;
  const plusOne = evaluation?.diaryPlusOneRewrite;
  if (!natural && !plusOne) {
    return null;
  }
  const common = { language: session.language, bcp47, isRubyAst, pin };
  return (
    <section
      data-testid="debrief-diary-rewrites"
      className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm [box-shadow:var(--shadow-card)]"
    >
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {t('components.debriefScoreCard.diaryRewriteTitle')}
      </h3>
      {natural && (
        <RewriteCard
          pinKey="natural"
          label={t('components.debriefScoreCard.diaryNaturalLabel')}
          labelClass="text-[var(--state-ai-speaking)]"
          text={natural}
          {...common}
        />
      )}
      {plusOne && (
        <RewriteCard
          pinKey="plusone"
          label={t('components.debriefScoreCard.diaryPlusOneLabel')}
          labelClass="text-[var(--state-success)]"
          text={plusOne}
          {...common}
        />
      )}
    </section>
  );
}
