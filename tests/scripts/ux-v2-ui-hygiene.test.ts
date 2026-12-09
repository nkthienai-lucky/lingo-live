import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * WP-3.5 lint-lock: patterns the UI v2 retired must not creep back into `src/ui` (`UX-DS-*`,
 * `UX-XC-*`). Each rule has a replacement, so a hit is always fixable in one line.
 */
const UI_DIR = resolve(__dirname, '../../src/ui');

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else if (/\.(tsx?|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const FILES = walk(UI_DIR).map((file) => ({
  rel: relative(resolve(__dirname, '../..'), file).replace(/\\/g, '/'),
  text: readFileSync(file, 'utf8'),
}));

function hits(pattern: RegExp, allow: (rel: string) => boolean = () => false): string[] {
  return FILES.filter((f) => !allow(f.rel) && pattern.test(f.text)).map((f) => f.rel);
}

describe('UI hygiene grep guards (WP-3.5)', () => {
  it('has no arbitrary 10px/11px text sizes (use text-2xs, a 12px floor)', () => {
    expect(hits(/text-\[(10|11)px\]/)).toEqual([]);
  });

  it('has no hand-rolled focus rings (use .lingo-focusable)', () => {
    expect(hits(/focus-visible:ring-/)).toEqual([]);
  });

  it('has no viewport-unit heights that ignore mobile browser chrome (use dvh)', () => {
    expect(hits(/\b(max-|min-)?h-\[[0-9.]+vh\]|max-lg:max-h-\[[0-9.]+vh\]/)).toEqual([]);
  });

  it('keeps hard-coded UI locales in src/ui/utils/format.ts only', () => {
    expect(hits(/['"](vi-VN|en-US)['"]/, (rel) => rel === 'src/ui/utils/format.ts')).toEqual([]);
  });

  it('never injects raw HTML', () => {
    expect(hits(/dangerouslySetInnerHTML\s*=/)).toEqual([]);
  });

  it('never claims "100% riêng tư" / "100% trên máy" (UX-AV-07: free-tier Gemini may use content)', () => {
    const root = resolve(__dirname, '../..');
    const scanned = [
      ...walk(resolve(root, 'src')),
      ...['index.html', 'vite.config.ts', 'README.md'].map((f) => resolve(root, f)),
    ].filter((file) => existsSync(file) && !file.endsWith('.json'));
    const offenders = scanned
      .filter((file) => {
        // Comments may quote the retired claim ("Replaces any ..."); only shipped text counts.
        const code = readFileSync(file, 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^\s*\/\/.*$/gm, '');
        return /100\s*%\s*(riêng tư|trên máy)/i.test(code);
      })
      .map((file) => relative(root, file).replace(/\\/g, '/'));
    expect(offenders).toEqual([]);
  });
});
