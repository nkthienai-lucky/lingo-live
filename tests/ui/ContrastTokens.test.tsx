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

/** Returns the body of the first `{ ... }` block whose selector contains `selectorNeedle`. */
function blockBody(selectorNeedle: string): string {
  const start = TOKENS_CSS.indexOf(selectorNeedle);
  if (start === -1) throw new Error(`selector not found: ${selectorNeedle}`);
  const open = TOKENS_CSS.indexOf('{', start);
  const close = TOKENS_CSS.indexOf('}', open);
  return TOKENS_CSS.slice(open + 1, close);
}

function token(body: string, name: string): string {
  const match = new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(body);
  if (!match) throw new Error(`token ${name} missing or not a #rrggbb hex`);
  return match[1];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const THEME_BLOCKS = {
  dark: ":root,\n[data-theme='dark']",
  'light (prefers-color-scheme)': ":root:not([data-theme='dark'])",
  'light (explicit)': "[data-theme='light']",
} as const;

describe('HF-08 success solid tokens meet WCAG AA (UX-DS-01)', () => {
  afterEach(() => {
    cleanup();
  });

  it('contrastRatio helper matches known WCAG values', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
    // Regression reference: white on the dark --state-success is ~1.92:1 (fails AA).
    expect(contrastRatio('#ffffff', '#34d399')).toBeCloseTo(1.92, 1);
  });

  for (const [theme, selector] of Object.entries(THEME_BLOCKS)) {
    it(`${theme}: --on-success on --state-success-solid (and hover) >= 4.5:1`, () => {
      const body = blockBody(selector);
      const fg = token(body, '--on-success');
      expect(contrastRatio(fg, token(body, '--state-success-solid'))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(fg, token(body, '--state-success-solid-hover'))).toBeGreaterThanOrEqual(
        4.5,
      );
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
