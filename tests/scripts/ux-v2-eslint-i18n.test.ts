import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

async function lint(code: string, filePath: string) {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === 'no-restricted-syntax');
}

describe('eslint hardcoded Vietnamese JSX text rule (UX-XC-18, WP-1.0)', () => {
  it('warns (not errors) on JSXText containing Vietnamese diacritics in src components', async () => {
    const messages = await lint(
      'export const A = () => <button>Bắt đầu ngay</button>;\n',
      'src/ui/components/Example.tsx',
    );
    expect(messages).toHaveLength(1);
    expect(messages[0].severity).toBe(1);
    expect(messages[0].message).toContain('t(');
  });

  it('ignores JSXText without Vietnamese characters and translated expressions', async () => {
    const messages = await lint(
      "export const A = () => <div>OK <b>{t('app.name')}</b> 12:30 Pinyin</div>;\n",
      'src/ui/components/Example.tsx',
    );
    expect(messages).toHaveLength(0);
  });
});
