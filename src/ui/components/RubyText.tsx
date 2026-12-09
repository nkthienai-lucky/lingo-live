import { Fragment } from 'react';
import { parseJaRuby, stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';

export interface RubyTextProps {
  text: string;
  showRuby?: boolean;
  className?: string;
  lang?: string;
}

/**
 * XSS-safe Furigana `<ruby>` renderer (`BR-10`, `BR-11`, `TC-24`).
 * Renders `parseJaRuby(text)` AST segments via pure React JSX text nodes (zero `dangerouslySetInnerHTML`)
 * with `<rp>` fallbacks; `<rt>` size comes from tokens.css (`max(0.6875em, 0.6875rem)`).
 */
export function RubyText({ text, showRuby = true, className, lang }: RubyTextProps) {
  const rendered = showRuby
    ? parseJaRuby(text).segments.map((seg, idx) =>
        seg.type === 'ruby' ? (
          <ruby key={`${idx}-${seg.base}`}>
            {seg.base}
            <rp>(</rp>
            <rt>{seg.rt}</rt>
            <rp>)</rp>
          </ruby>
        ) : (
          <Fragment key={`${idx}-text`}>{seg.text}</Fragment>
        ),
      )
    : stripJaRubyAnnotations(text);

  if (lang || className) {
    return (
      <span lang={lang} className={className}>
        {rendered}
      </span>
    );
  }

  return <>{rendered}</>;
}

export default RubyText;
