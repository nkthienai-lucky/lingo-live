import { createAppError, type LingoAppError } from '../errors/AppError';

/** Plain text or Furigana `<ruby>` AST segment produced by `parseJaRuby()`. */
export type JaRubySegment =
  { type: 'text'; text: string } | { type: 'ruby'; base: string; rt: string };

/** Non-throwing parse diagnostic emitted when `{kanji|kana}` syntax is malformed (`LL-CNT-705`). */
export interface JaRubyWarning {
  code: 'LL-CNT-705';
  reason:
    | 'unclosed_brace'
    | 'stray_close_brace'
    | 'missing_pipe'
    | 'empty_part'
    | 'nested_brace'
    | 'extra_pipe';
  index: number;
  error: LingoAppError;
}

/** Result of parsing a Japanese string with `{kanji|kana}` ruby tokens. */
export interface JaRubyParseResult {
  segments: JaRubySegment[];
  warnings: JaRubyWarning[];
  hasMalformedSyntax: boolean;
}

function appendTextSegment(segments: JaRubySegment[], text: string): void {
  if (text.length === 0) {
    return;
  }
  const prev = segments[segments.length - 1];
  if (prev && prev.type === 'text') {
    prev.text += text;
    return;
  }
  segments.push({ type: 'text', text });
}

function makeWarning(reason: JaRubyWarning['reason'], index: number): JaRubyWarning {
  return {
    code: 'LL-CNT-705',
    reason,
    index,
    error: createAppError('LL-CNT-705', {
      safeContext: { reason, index },
    }),
  };
}

function scanBalancedBraces(
  input: string,
  openIndex: number,
): { closeIndex: number; sawNested: boolean } {
  let depth = 1;
  let sawNested = false;

  for (let j = openIndex + 1; j < input.length; j += 1) {
    const ch = input[j];
    if (ch === '{') {
      depth += 1;
      sawNested = true;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return { closeIndex: j, sawNested };
      }
    }
  }

  return { closeIndex: -1, sawNested };
}

/**
 * XSS-safe `{kanji|kana}` parser producing React-renderable AST segments (`BR-10`, `BR-11`, `TC-24`).
 * Never parses HTML tags/attributes; HTML stays literal plain text.
 * Malformed `{...}` or `|` tokens fall back cleanly to plain `{ type: 'text' }` segments with `LL-CNT-705`.
 */
export function parseJaRuby(input: string): JaRubyParseResult {
  if (input.length === 0) {
    return { segments: [], warnings: [], hasMalformedSyntax: false };
  }

  const segments: JaRubySegment[] = [];
  const warnings: JaRubyWarning[] = [];
  let textStart = 0;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (ch === '}') {
      appendTextSegment(segments, input.slice(textStart, i + 1));
      warnings.push(makeWarning('stray_close_brace', i));
      i += 1;
      textStart = i;
      continue;
    }

    if (ch !== '{') {
      i += 1;
      continue;
    }

    appendTextSegment(segments, input.slice(textStart, i));
    const { closeIndex, sawNested } = scanBalancedBraces(input, i);

    if (closeIndex === -1) {
      warnings.push(makeWarning('unclosed_brace', i));
      appendTextSegment(segments, input.slice(i));
      textStart = input.length;
      break;
    }

    const rawToken = input.slice(i, closeIndex + 1);
    if (sawNested) {
      warnings.push(makeWarning('nested_brace', i));
      appendTextSegment(segments, rawToken);
      i = closeIndex + 1;
      textStart = i;
      continue;
    }

    const inner = input.slice(i + 1, closeIndex);
    const parts = inner.split('|');

    if (parts.length < 2) {
      warnings.push(makeWarning('missing_pipe', i));
      appendTextSegment(segments, rawToken);
    } else if (parts.length > 2) {
      warnings.push(makeWarning('extra_pipe', i));
      appendTextSegment(segments, rawToken);
    } else {
      const [base, rt] = parts;
      if (base.trim().length === 0 || rt.trim().length === 0) {
        warnings.push(makeWarning('empty_part', i));
        appendTextSegment(segments, rawToken);
      } else {
        segments.push({ type: 'ruby', base, rt });
      }
    }

    i = closeIndex + 1;
    textStart = i;
  }

  if (textStart < input.length) {
    appendTextSegment(segments, input.slice(textStart));
  }

  return {
    segments,
    warnings,
    hasMalformedSyntax: warnings.length > 0,
  };
}

/** Returns `true` when `input` contains any malformed `{kanji|kana}` syntax (`LL-CNT-705`). */
export function hasMalformedJaRubySyntax(input: string): boolean {
  return parseJaRuby(input).hasMalformedSyntax;
}

/** Extracts plain Japanese text by stripping `{kanji|kana}` readings down to their base text. */
export function stripJaRubyAnnotations(input: string): string {
  const { segments } = parseJaRuby(input);
  return segments.map((seg) => (seg.type === 'ruby' ? seg.base : seg.text)).join('');
}
