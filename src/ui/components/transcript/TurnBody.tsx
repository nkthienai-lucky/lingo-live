import { Fragment, type ReactNode, useMemo } from 'react';
import { parseJaRuby } from '../../../core/languages/JaRubyParser';
import type { LanguageCode } from '../../../core/storage/types';
import { RubyText } from '../RubyText';
import { splitWordParts, tokenizeWords, type WordPart } from './wordSegmenter';

export type WordClickHandler = (word: string, contextSentence: string) => void;

const CLEAN_WORD_CLASS =
  'inline cursor-pointer rounded text-start transition-colors hover:text-[var(--accent-text)] hover:underline decoration-dotted underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]';
const TOKEN_WORD_CLASS =
  'rounded px-1 py-0.5 text-start underline decoration-[var(--border-control)] underline-offset-4 hover:bg-[var(--bg-surface)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]';

export interface TurnBodyProps {
  turnId: string;
  text: string;
  language: LanguageCode;
  level: 0 | 1 | 2 | 3;
  isRubyAst: boolean;
  /** `undefined` renders plain text (no per-word buttons). */
  onWordClick: WordClickHandler | undefined;
  textClassName: string;
}

type RubyLevel3Item = { kind: 'ruby'; base: string; raw: string } | { kind: 'word'; word: string };

/** One word button: out of the tab order (`tabIndex=-1`); the turn's arrow keys move focus onto it. */
function WordButton({
  word,
  context,
  onWordClick,
  className,
  lang,
  children,
}: {
  word: string;
  context: string;
  onWordClick: WordClickHandler;
  className: string;
  lang?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      data-transcript-word=""
      lang={lang}
      onClick={() => onWordClick(word, context)}
      className={className}
    >
      {children ?? word}
    </button>
  );
}

function renderParts(
  parts: WordPart[],
  language: LanguageCode,
  context: string,
  keyPrefix: string,
  onWordClick: WordClickHandler,
) {
  return parts.map((part, idx) =>
    part.kind === 'text' ? (
      <Fragment key={`${keyPrefix}-txt-${idx}`}>{part.text}</Fragment>
    ) : (
      <Fragment key={`${keyPrefix}-word-${idx}`}>
        {part.lead}
        <WordButton
          word={part.core}
          context={context}
          onWordClick={onWordClick}
          className={CLEAN_WORD_CLASS}
          lang={language}
        />
        {part.trail}
      </Fragment>
    ),
  );
}

/**
 * Text of one committed turn. Tokenisation is memoised per `(language, text, level)`, and the whole
 * component is only re-rendered when its own turn changes (`TurnItem` is memoised), so streaming
 * interim text never re-segments earlier turns (`UX-STG-14`, `UX-XC-36`).
 */
export function TurnBody({
  turnId,
  text,
  language,
  level,
  isRubyAst,
  onWordClick,
  textClassName,
}: TurnBodyProps) {
  const parsedRuby = useMemo(() => (isRubyAst ? parseJaRuby(text) : null), [isRubyAst, text]);

  const level3 = useMemo(() => {
    if (level !== 3 || !onWordClick) {
      return null;
    }
    if (parsedRuby) {
      return {
        tokens: [] as string[],
        ruby: parsedRuby.segments.flatMap((seg): RubyLevel3Item[] =>
          seg.type === 'ruby'
            ? [{ kind: 'ruby', base: seg.base, raw: `{${seg.base}|${seg.rt}}` }]
            : tokenizeWords(language, seg.text).map((word) => ({ kind: 'word', word })),
        ),
      };
    }
    return { tokens: tokenizeWords(language, text), ruby: [] as RubyLevel3Item[] };
  }, [level, onWordClick, parsedRuby, language, text]);

  const useLevel3 = Boolean(level3 && (level3.ruby.length > 0 || level3.tokens.length > 0));

  const cleanParts = useMemo(
    () => (onWordClick && !useLevel3 && !parsedRuby ? splitWordParts(language, text) : null),
    [onWordClick, useLevel3, parsedRuby, language, text],
  );

  const cleanRubyParts = useMemo(
    () =>
      onWordClick && !useLevel3 && parsedRuby
        ? parsedRuby.segments.map((seg) =>
            seg.type === 'ruby' ? seg : { ...seg, parts: splitWordParts(language, seg.text) },
          )
        : null,
    [onWordClick, useLevel3, parsedRuby, language],
  );

  if (onWordClick && level3 && useLevel3) {
    return (
      <div
        lang={language}
        className={`flex flex-wrap ${textClassName} ${
          language === 'ja' || language === 'zh' ? 'gap-x-0.5 gap-y-1' : 'gap-1'
        }`}
      >
        {parsedRuby
          ? level3.ruby.map((item, idx) =>
              item.kind === 'ruby' ? (
                <WordButton
                  key={`${turnId}-ruby-${idx}`}
                  word={item.base}
                  context={text}
                  onWordClick={onWordClick}
                  className={TOKEN_WORD_CLASS}
                >
                  <RubyText text={item.raw} lang={language} />
                </WordButton>
              ) : (
                <WordButton
                  key={`${turnId}-tok-${idx}`}
                  word={item.word}
                  context={text}
                  onWordClick={onWordClick}
                  className={TOKEN_WORD_CLASS}
                />
              ),
            )
          : level3.tokens.map((token, idx) => (
              <WordButton
                key={`${turnId}-tok-${idx}`}
                word={token}
                context={text}
                onWordClick={onWordClick}
                className={TOKEN_WORD_CLASS}
              />
            ))}
      </div>
    );
  }

  if (onWordClick) {
    return (
      <p lang={language} className={textClassName}>
        {cleanRubyParts
          ? cleanRubyParts.map((seg, idx) =>
              seg.type === 'ruby' ? (
                <WordButton
                  key={`${turnId}-clean-ruby-${idx}`}
                  word={seg.base}
                  context={text}
                  onWordClick={onWordClick}
                  className={CLEAN_WORD_CLASS}
                  lang={language}
                >
                  <RubyText text={`{${seg.base}|${seg.rt}}`} showRuby={level >= 2} />
                </WordButton>
              ) : (
                <Fragment key={`${turnId}-clean-txt-${idx}`}>
                  {renderParts(seg.parts, language, text, `${turnId}-${idx}`, onWordClick)}
                </Fragment>
              ),
            )
          : renderParts(cleanParts ?? [], language, text, turnId, onWordClick)}
      </p>
    );
  }

  return (
    <p lang={language} className={textClassName}>
      {isRubyAst ? <RubyText text={text} showRuby={level >= 2} lang={language} /> : text}
    </p>
  );
}
