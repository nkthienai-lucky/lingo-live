import '../../../locales/lazy/components';
import { Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import type { LanguageCode, TranscriptFontScale } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import { RubyText } from '../RubyText';
import { getTranscriptTextClass } from './fontScale';
import { extractRecastSegments } from './recast';

export interface InterimBubbleProps {
  speaker: 'ai' | 'user';
  language: LanguageCode;
  level: 1 | 2 | 3;
  isRubyAst: boolean;
  fontScale: TranscriptFontScale;
  /** Retell `listen_story`: show a placeholder instead of the streaming story text. */
  maskDraft?: boolean;
  /** Called after the visible text grew so the pane can keep the newest line in view. */
  onGrow: () => void;
}

const CURSOR =
  'lingo-cursor-blink ms-1 inline-block h-4 w-1.5 rounded-sm bg-[var(--accent-text)] align-middle';

/**
 * Streaming (not yet committed) user transcript or AI draft. It subscribes to the store itself, so
 * every interim chunk re-renders only this bubble and never the committed turns, and it is
 * `aria-hidden`: only the committed turn is announced by the transcript log (`UX-XC-01`).
 */
export function InterimBubble({
  speaker,
  language,
  level,
  isRubyAst,
  fontScale,
  maskDraft = false,
  onGrow,
}: InterimBubbleProps) {
  const text = useSessionStore((s) => (speaker === 'ai' ? s.aiDraftText : s.interimUserText));

  useEffect(() => {
    if (text) {
      onGrow();
    }
  }, [text, onGrow]);

  if (!text) {
    return null;
  }

  const speakerLabel =
    speaker === 'ai'
      ? t('components.transcriptPane.aiSpeaker')
      : t('components.transcriptPane.userSpeaker');

  if (speaker === 'user') {
    return (
      <div
        aria-hidden="true"
        className="flex max-w-[92%] flex-col gap-1 self-end rounded-2xl rounded-tr-sm border border-[var(--accent-text)]/25 bg-[var(--tint-brand-bg)]/60 p-3.5 sm:max-w-[85%]"
      >
        <span className="text-xs font-semibold text-[var(--accent-text)]">{speakerLabel}</span>
        <p lang={language} className={getTranscriptTextClass(fontScale, true)}>
          {text}
          <span className={CURSOR} />
        </p>
      </div>
    );
  }

  if (maskDraft) {
    return (
      <div
        aria-hidden="true"
        data-testid="retell-masked-draft"
        className="flex max-w-[92%] flex-col gap-1.5 self-start rounded-2xl rounded-tl-sm border border-[var(--state-ai-speaking)]/35 bg-[var(--tint-ai-bg)]/75 p-3.5 sm:max-w-[85%]"
      >
        <span className="text-xs font-semibold text-[var(--state-ai-speaking)]">
          {speakerLabel}
        </span>
        <p className="text-xs text-[var(--text-secondary)]">
          {t('retellMask.draftPlaying')}
          <span className={CURSOR} />
        </p>
      </div>
    );
  }

  const { mainText, recasts } = extractRecastSegments(text, true);
  if (!mainText && recasts.length === 0) {
    return null;
  }
  return (
    <div
      aria-hidden="true"
      className="flex max-w-[92%] flex-col gap-1.5 self-start rounded-2xl rounded-tl-sm border border-[var(--state-ai-speaking)]/35 bg-[var(--tint-ai-bg)]/75 p-3.5 sm:max-w-[85%]"
    >
      <span className="text-xs font-semibold text-[var(--state-ai-speaking)]">{speakerLabel}</span>
      {mainText && (
        <p lang={language} className={getTranscriptTextClass(fontScale, true)}>
          {isRubyAst ? (
            <RubyText text={mainText} showRuby={level >= 2} lang={language} />
          ) : (
            mainText
          )}
          <span className={CURSOR} />
        </p>
      )}
      {recasts.map((recastSentence, idx) => (
        <div
          key={`draft-recast-${idx}`}
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--state-success)]/40 bg-[var(--tint-success-bg)]/85 px-3 py-2 text-xs font-medium text-[var(--state-success)] [box-shadow:var(--shadow-control)]"
        >
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--state-success)]/15">
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
          </span>
          <span>{t('uxStage.transcript.recastLead')}</span>
          <span lang={language} className="font-semibold text-[var(--text-primary)]">
            {isRubyAst ? (
              <RubyText text={recastSentence} showRuby={level >= 2} lang={language} />
            ) : (
              recastSentence
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
