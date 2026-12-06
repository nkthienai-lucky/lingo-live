import { describe, expect, it } from 'vitest';
import {
  hasMalformedJaRubySyntax,
  parseJaRuby,
  stripJaRubyAnnotations,
} from '../../../src/core/languages/JaRubyParser';

describe('JaRubyParser (TC-24, BR-10, BR-11, LL-CNT-705)', () => {
  it('parses valid {kanji|kana} annotations alongside plain text', () => {
    const result = parseJaRuby('明日の{会議|かいぎ}は{十時|じゅうじ}です。');
    expect(result.hasMalformedSyntax).toBe(false);
    expect(result.warnings).toEqual([]);
    expect(result.segments).toEqual([
      { type: 'text', text: '明日の' },
      { type: 'ruby', base: '会議', rt: 'かいぎ' },
      { type: 'text', text: 'は' },
      { type: 'ruby', base: '十時', rt: 'じゅうじ' },
      { type: 'text', text: 'です。' },
    ]);
  });

  it('keeps XSS HTML payloads as literal plain text segments without script injection (TC-24)', () => {
    const payload = '{会議|かいぎ}<img src=x onerror=alert(1)><script>alert(2)</script>';
    const result = parseJaRuby(payload);

    expect(result.hasMalformedSyntax).toBe(false);
    expect(result.warnings).toEqual([]);
    expect(result.segments).toEqual([
      { type: 'ruby', base: '会議', rt: 'かいぎ' },
      { type: 'text', text: '<img src=x onerror=alert(1)><script>alert(2)</script>' },
    ]);
  });

  it('returns empty segments for empty input', () => {
    const result = parseJaRuby('');
    expect(result).toEqual({
      segments: [],
      warnings: [],
      hasMalformedSyntax: false,
    });
  });

  it('falls back safely to plain text and emits LL-CNT-705 warnings on malformed syntax', () => {
    const malformedInputs = [
      '{broken',
      'prefix {broken',
      '{nopipe}',
      '{foo|}',
      '{|bar}',
      '{   |kana}',
      '{kanji|   }',
      '{a|b|c}',
      '{a|{b|c}}',
      'stray } brace',
    ];

    for (const input of malformedInputs) {
      const result = parseJaRuby(input);
      expect(result.hasMalformedSyntax).toBe(true);
      expect(hasMalformedJaRubySyntax(input)).toBe(true);
      expect(result.warnings.length).toBeGreaterThanOrEqual(1);
      expect(result.warnings[0].code).toBe('LL-CNT-705');
      expect(result.warnings[0].error.code).toBe('LL-CNT-705');
      expect(result.segments).toEqual([{ type: 'text', text: input }]);
    }
  });

  it('recovers after a malformed token so subsequent valid {kanji|kana} tokens still parse', () => {
    const result = parseJaRuby('{broken} and {会議|かいぎ}');
    expect(result.hasMalformedSyntax).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].code).toBe('LL-CNT-705');
    expect(result.segments).toEqual([
      { type: 'text', text: '{broken} and ' },
      { type: 'ruby', base: '会議', rt: 'かいぎ' },
    ]);
  });

  it('strips {kanji|kana} annotations cleanly to plain Japanese text', () => {
    expect(stripJaRubyAnnotations('{会議|かいぎ}に{参加|さんか}します。')).toBe(
      '会議に参加します。',
    );
    expect(stripJaRubyAnnotations('{broken text')).toBe('{broken text');
  });
});
