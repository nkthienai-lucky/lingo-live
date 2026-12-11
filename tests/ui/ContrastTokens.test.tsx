import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Stub the heavy key panel so the test can trigger the "just saved" banner directly.
vi.mock('../../src/ui/components/GeminiApiKeyPanel', () => ({
  GeminiApiKeyPanel: ({ onKeyAdded }: { onKeyAdded?: () => void }) => (
    <button type="button" onClick={() => onKeyAdded?.()}>
      stub-save-key
    </button>
  ),
}));

import { KeyVaultModal } from '../../src/ui/components/KeyVaultModal';

const TOKENS_CSS = readFileSync(resolve(__dirname, '../../src/ui/styles/tokens.css'), 'utf8');
const PAIRS = (
  JSON.parse(readFileSync(resolve(__dirname, '../../scripts/contrast-pairs.json'), 'utf8')) as {
    pairs: Array<{ kind: 'text' | 'nontext'; fg: string; bg: string; min: number }>;
  }
).pairs;

/** Returns the body of the first `{ ... }` block whose selector contains `selectorNeedle`. */
function blockBody(selectorNeedle: string): string {
  const start = TOKENS_CSS.indexOf(selectorNeedle);
  if (start === -1) throw new Error(`selector not found: ${selectorNeedle}`);
  const open = TOKENS_CSS.indexOf('{', start);
  const close = TOKENS_CSS.indexOf('}', open);
  return TOKENS_CSS.slice(open + 1, close);
}

function declarations(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    map.set(m[1], m[2].replace(/\s+/g, ' ').trim());
  }
  return map;
}

/** Light is the default (`:root`); dark is declared twice (explicit choice vs "system" on a dark OS). */
const THEME_BLOCKS = {
  light: ":root,\n[data-theme='light']",
  dark: "[data-theme='dark']",
  'dark (system)': ":root[data-theme='system']",
} as const;

/** `:root {` with no selector list: theme-independent tokens shared by every theme. */
const SHARED_BODY = (() => {
  const idx = TOKENS_CSS.search(/^:root\s*\{/m);
  if (idx === -1) return '';
  return TOKENS_CSS.slice(TOKENS_CSS.indexOf('{', idx) + 1, TOKENS_CSS.indexOf('}', idx));
})();

type ThemeName = keyof typeof THEME_BLOCKS;

/** Resolved cascade for a theme: shared tokens, then light defaults, then the dark overrides. */
function themeTokens(theme: ThemeName): Map<string, string> {
  const merged = new Map([
    ...declarations(SHARED_BODY),
    ...declarations(blockBody(THEME_BLOCKS.light)),
  ]);
  if (theme !== 'light') {
    for (const [k, v] of declarations(blockBody(THEME_BLOCKS[theme]))) merged.set(k, v);
  }
  return merged;
}

function resolveVar(tokens: Map<string, string>, name: string): string {
  let value = tokens.get(name);
  if (value === undefined) throw new Error(`token ${name} missing`);
  for (let i = 0; i < 5; i += 1) {
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    if (!ref) break;
    value = tokens.get(ref[1]);
    if (value === undefined) throw new Error(`token ${ref[1]} missing`);
  }
  return value;
}

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba {
  const hex = /^#([0-9a-fA-F]{6})$/.exec(value);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgb = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+)\s*)?\)$/.exec(value);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), Number(rgb[4] ?? 1)];
  throw new Error(`unsupported colour literal: ${value}`);
}

function luminance([r, g, b]: Rgba): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function pairRatio(tokens: Map<string, string>, fgName: string, bgName: string): number {
  const bg = parseColor(resolveVar(tokens, bgName));
  const fgRaw = parseColor(resolveVar(tokens, fgName));
  const a = fgRaw[3];
  const fg: Rgba = [
    fgRaw[0] * a + bg[0] * (1 - a),
    fgRaw[1] * a + bg[1] * (1 - a),
    fgRaw[2] * a + bg[2] * (1 - a),
    1,
  ];
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function relativeLuminance(hex: string): number {
  return luminance(parseColor(hex));
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('HF-08 success solid tokens meet WCAG AA (UX-DS-01)', () => {
  afterEach(() => {
    cleanup();
  });

  it('contrastRatio helper matches known WCAG values', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
    // Regression reference: white on the dark --state-success is ~1.92:1 (fails AA).
    expect(contrastRatio('#ffffff', '#34d399')).toBeCloseTo(1.92, 1);
  });

  for (const theme of Object.keys(THEME_BLOCKS) as ThemeName[]) {
    it(`${theme}: --on-success on --state-success-solid (and hover) >= 4.5:1`, () => {
      const tokens = themeTokens(theme);
      expect(pairRatio(tokens, '--on-success', '--state-success-solid')).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        pairRatio(tokens, '--on-success', '--state-success-solid-hover'),
      ).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('KeyVault "Hoàn tất & Bắt đầu" button uses the solid success token pair', () => {
    render(<KeyVaultModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'stub-save-key' }));

    const btn = screen.getByRole('button', { name: 'Hoàn tất & Bắt đầu' });
    expect(btn.className).toContain('bg-[var(--state-success-solid)]');
    expect(btn.className).toContain('text-[var(--on-success)]');
    expect(btn.className).toContain('hover:bg-[var(--state-success-solid-hover)]');
    expect(btn.className).not.toMatch(/\btext-white\b/);
    expect(btn.className).not.toContain('bg-[var(--state-success)]');
  });
});

describe('UX-DS-23 contrast pairs from scripts/contrast-pairs.json (WCAG 2.2 AA)', () => {
  it('declares a non-trivial pair list covering text and non-text', () => {
    expect(PAIRS.filter((p) => p.kind === 'text').length).toBeGreaterThanOrEqual(20);
    expect(PAIRS.filter((p) => p.kind === 'nontext').length).toBeGreaterThanOrEqual(10);
  });

  for (const theme of Object.keys(THEME_BLOCKS) as ThemeName[]) {
    it(`${theme}: every declared pair meets its minimum ratio`, () => {
      const tokens = themeTokens(theme);
      const failures = PAIRS.flatMap((p) => {
        try {
          const ratio = pairRatio(tokens, p.fg, p.bg);
          return ratio < p.min ? [`${p.fg} on ${p.bg}: ${ratio.toFixed(2)} < ${p.min}`] : [];
        } catch (error) {
          return [`${p.fg} on ${p.bg}: ${(error as Error).message}`];
        }
      });
      expect(failures).toEqual([]);
    });
  }

  it('declares the two dark blocks identically (drift guard)', () => {
    // Byte-identical apart from indentation (the `system` copy is nested in `@media`).
    const normalise = (body: string) => body.replace(/\s+/g, ' ').trim();
    expect(normalise(blockBody(THEME_BLOCKS.dark))).toBe(
      normalise(blockBody(THEME_BLOCKS['dark (system)'])),
    );
  });

  it('nests the system copy of the dark palette in a dark colour-scheme media query', () => {
    expect(TOKENS_CSS).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s*:root\[data-theme='system'\] \{/,
    );
    expect(TOKENS_CSS).not.toContain('prefers-color-scheme: light');
  });

  it('control borders are at least 3:1 on the input surface (WCAG 1.4.11)', () => {
    for (const theme of Object.keys(THEME_BLOCKS) as ThemeName[]) {
      expect(
        pairRatio(themeTokens(theme), '--border-control-strong', '--surface-control'),
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('theme-independent tokens live in one shared `:root {}` block', () => {
    const shared = declarations(SHARED_BODY);
    for (const name of ['--on-success', '--on-accent', '--on-danger', '--state-success-solid']) {
      expect(shared.has(name), name).toBe(true);
    }
  });

  it('v3 sticker-warm: --on-accent is a concrete ink value shared by both themes', () => {
    // White on the orange CTA is only 2.59:1, so the CTA text is ink in every theme.
    expect(declarations(SHARED_BODY).get('--on-accent')).toBe('#1e2a44');
  });

  for (const theme of ['dark', 'dark (system)'] as const) {
    it(`${theme}: --ink card sits one step above the canvas (spec 5.1 dark sticker variant)`, () => {
      const tokens = themeTokens(theme);
      expect(luminance(parseColor(resolveVar(tokens, '--ink')))).toBeGreaterThan(
        luminance(parseColor(resolveVar(tokens, '--bg-canvas'))),
      );
    });
  }

  for (const theme of Object.keys(THEME_BLOCKS) as ThemeName[]) {
    it(`${theme}: accent hover is lighter than the CTA fill (relative luminance >= 0.274)`, () => {
      const tokens = themeTokens(theme);
      const hover = luminance(parseColor(resolveVar(tokens, '--accent-solid-hover')));
      const fill = luminance(parseColor(resolveVar(tokens, '--accent-solid-bg')));
      expect(hover).toBeGreaterThanOrEqual(0.274);
      expect(hover).toBeGreaterThan(fill);
    });

    it(`${theme}: CTA shadow and ambient wash no longer use the old hard-coded blue`, () => {
      const tokens = themeTokens(theme);
      for (const name of ['--shadow-cta', '--bg-ambient']) {
        expect(resolveVar(tokens, name), name).not.toMatch(/29 78 216|37 99 235|59 130 246/);
      }
    });
  }

  it('unused --accent-amber token (3.19:1 on light) is gone', () => {
    expect(TOKENS_CSS).not.toContain('--accent-amber');
  });
});
