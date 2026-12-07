import { describe, expect, it } from 'vitest';
import {
  escapeCsvField,
  exportMistakesToAnkiCsv,
  exportPhrasebookToAnkiCsv,
  formatAnkiText,
  neutralizeCsvFormula,
} from '../../../src/core/storage/AnkiCsvExporter';
import type { MistakeEntry, PhrasebookEntry } from '../../../src/core/storage/types';

describe('AnkiCsvExporter (TC-49)', () => {
  it('neutralizes OWASP CSV formula triggers before RFC 4180 double-quoting', () => {
    expect(neutralizeCsvFormula('=CMD("calc")')).toBe('\'=CMD("calc")');
    expect(neutralizeCsvFormula('+1+1')).toBe("'+1+1");
    expect(neutralizeCsvFormula('-2+3')).toBe("'-2+3");
    expect(neutralizeCsvFormula('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(neutralizeCsvFormula('\t=1+1')).toBe("'\t=1+1");
    expect(neutralizeCsvFormula('\r=evil')).toBe("'\r=evil");
    expect(neutralizeCsvFormula('  +cmd')).toBe("'  +cmd");
    expect(neutralizeCsvFormula('Normal "quoted" text')).toBe('Normal "quoted" text');

    expect(escapeCsvField('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvField('Normal "text"')).toBe('"Normal ""text"""');
  });

  it('converts JA {kanji|kana} to Anki kanji[kana] furigana notation cleanly', () => {
    expect(formatAnkiText('{変更|へんこう}をお{願|ねが}いします', 'ja')).toBe(
      '変更[へんこう]をお願[ねが]いします',
    );
    expect(formatAnkiText('normal english {stay|intact}', 'en')).toBe(
      'normal english {stay|intact}',
    );
  });

  it('exports UTF-8 BOM + Anki headers, omits deleted records, and protects Mistake Bank & Phrasebook cells', () => {
    const mistakes: MistakeEntry[] = [
      {
        id: 'm1',
        language: 'ja',
        category: 'honorifics',
        patternSummary: 'Thiếu kính ngữ',
        userUtterance: '{変更|へんこう}して',
        correctedUtterance: '=HYPERLINK("http://evil") {変更|へんこう}をお願いします',
        explanationVi: 'Dùng dạng khiêm tốn',
        occurrences: 3,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'm2-deleted',
        language: 'en',
        category: 'word_choice',
        patternSummary: 'Deleted mistake',
        userUtterance: 'Deleted',
        correctedUtterance: 'Removed',
        explanationVi: 'Hidden',
        occurrences: 1,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 1000,
        updatedAt: 1000,
        deletedAt: 2000,
      },
    ];

    const mistakeCsv = exportMistakesToAnkiCsv(mistakes);
    expect(mistakeCsv.startsWith('\uFEFF#separator:comma\n#html:false\n')).toBe(true);
    expect(mistakeCsv).toContain('変更[へんこう]して — Thiếu kính ngữ');
    expect(mistakeCsv).toContain('"\'=HYPERLINK(""http://evil"") 変更[へんこう]をお願いします');
    expect(mistakeCsv).not.toContain('Deleted mistake');

    const phrases: PhrasebookEntry[] = [
      {
        id: 'p1',
        language: 'en',
        phrase: '+SUM(1,2) "Best regards"',
        phonetics: '/best rɪˈɡɑːdz/',
        meaningVi: 'Trân trọng',
        targetBand: 'IELTS 7.0',
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'p2-deleted',
        language: 'en',
        phrase: 'Deleted phrase',
        meaningVi: 'Deleted',
        targetBand: 'B1',
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: 2000,
      },
    ];

    const phraseCsv = exportPhrasebookToAnkiCsv(phrases);
    expect(phraseCsv.startsWith('\uFEFF#separator:comma\n#html:false\n')).toBe(true);
    expect(phraseCsv).toContain('"\'+SUM(1,2) ""Best regards"""');
    expect(phraseCsv).toContain('lingo-live en phrasebook IELTS_7.0');
    expect(phraseCsv).not.toContain('Deleted phrase');
  });
});
