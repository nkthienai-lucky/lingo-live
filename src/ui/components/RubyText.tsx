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
 * with `<rt className="text-[0.7em]">` (`>= 0.6875em`).
 */
export function RubyText({ text, showRuby = true, className, lang }: RubyTextProps) {
  const rendered = showRuby
    ? parseJaRuby(text).segments.map((seg, idx) =>
        seg.type === 'ruby' ? (
          <ruby key={`${idx}-${seg.base}`}>
            {seg.base}
            <rt className="text-[0.7em]">{seg.rt}</rt>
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
