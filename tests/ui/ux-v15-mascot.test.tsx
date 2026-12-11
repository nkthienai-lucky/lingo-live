/**
 * WP-1.5b: the "Bóng" mascot (spec §5.4). Four decorative JSX SVG poses, each ≤ 3 KB gzip, never
 * reachable from entry code, and the sleeping pose on the Mistake bank / Phrasebook empty states.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { t } from '../../src/locales';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { MistakeBankPanel } from '../../src/ui/components/MistakeBankPanel';
import { PhrasebookPanel } from '../../src/ui/components/PhrasebookPanel';
import { BongCelebrate, BongListen, BongSleep, BongWave } from '../../src/ui/components/mascot';

const SRC = resolve(__dirname, '../../src');
const MASCOT_DIR = resolve(SRC, 'ui/components/mascot');

afterEach(() => {
  cleanup();
});

describe('Bóng poses', () => {
  it.each([BongWave, BongListen, BongCelebrate, BongSleep])('%o is decorative', (C) => {
    const { container } = render(<C />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(1);
    const svg = svgs[0];
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveClass('ll-mascot');
    // Outline follows the theme (ink in light, cream in dark).
    expect(svg.querySelector('path')).toHaveAttribute('stroke', 'var(--sticker-border-color)');
    // Nothing a screen reader or the Live session could pick up as text.
    expect(svg.querySelector('text, title, desc, image, foreignObject')).toBeNull();
    expect(svg.textContent).toBe('');
  });

  it('each pose source stays within 3 KB gzip', () => {
    for (const f of ['BongWave', 'BongListen', 'BongCelebrate', 'BongSleep', 'BongBase'])
      expect(
        gzipSync(readFileSync(resolve(MASCOT_DIR, `${f}.tsx`)), { level: 9 }).length,
      ).toBeLessThanOrEqual(3072);
  });

  it('animate adds the bounce class only when requested', () => {
    for (const C of [BongWave, BongListen, BongCelebrate, BongSleep]) {
      const { container, unmount } = render(<C />);
      expect(container.querySelector('svg')).not.toHaveClass('ll-mascot--bounce');
      unmount();
      const animated = render(<C animate className="extra" />);
      const svg = animated.container.querySelector('svg');
      expect(svg).toHaveClass('ll-mascot', 'll-mascot--bounce', 'extra');
      animated.unmount();
    }
  });

  it('size sets the rendered width and keeps the 120x110 aspect ratio', () => {
    const { container } = render(<BongWave size={60} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 120 110');
    expect(svg).toHaveAttribute('width', '60');
    expect(svg).toHaveAttribute('height', '55');
  });

  it('poses use theme tokens for their body colours', () => {
    const fills = [BongWave, BongListen, BongCelebrate, BongSleep].map((C) => {
      const { container, unmount } = render(<C />);
      const fill = container.querySelector('path')?.getAttribute('fill');
      unmount();
      return fill;
    });
    expect(fills).toEqual([
      'var(--highlight)',
      'var(--family-talk-bg)',
      'var(--family-sound-bg)',
      'var(--bg-canvas)',
    ]);
  });
});

/** Static value imports (`import … from` / `export … from` / side-effect `import '…'`); skips `import()`. */
const STATIC_IMPORT_RE =
  /(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?\bfrom\s*)?['"]([^'"]+)['"]/g;

function resolveSpecifier(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) {
    return null;
  }
  const base = resolve(dirname(from), spec);
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, 'index.ts'),
    resolve(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate) && /\.tsx?$/.test(candidate)) {
      return candidate;
    }
  }
  return null;
}

function staticClosure(roots: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const file = stack.pop() as string;
    if (seen.has(file)) {
      continue;
    }
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(STATIC_IMPORT_RE)) {
      const dep = resolveSpecifier(file, m[1]);
      if (dep) {
        stack.push(dep);
      }
    }
  }
  return seen;
}

describe('Bóng chunking', () => {
  it('mascot modules are not imported by entry code', () => {
    const entry = staticClosure([
      resolve(SRC, 'main.tsx'),
      resolve(SRC, 'App.tsx'),
      resolve(SRC, 'ui/screens/HomeScreen.tsx'),
    ]);
    // Sanity: the walk really covers the entry graph.
    expect(entry.has(resolve(SRC, 'ui/screens/HomeScreen.tsx'))).toBe(true);
    expect(entry.size).toBeGreaterThan(20);
    const leaked = [...entry].filter((file) => file.startsWith(MASCOT_DIR + sep));
    expect(leaked).toEqual([]);
    expect(entry.has(resolve(SRC, 'ui/components/MistakeBankPanel.tsx'))).toBe(false);
    expect(entry.has(resolve(SRC, 'ui/components/PhrasebookPanel.tsx'))).toBe(false);
  });
});

describe('Bóng on empty states', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });

  it('Mistake bank empty state shows the sleeping mascot and keeps its copy', () => {
    const { container } = render(<MistakeBankPanel />);
    const mascots = container.querySelectorAll('svg.ll-mascot');
    expect(mascots).toHaveLength(1);
    expect(mascots[0]).toHaveAttribute('aria-hidden', 'true');
    expect(mascots[0].querySelector('path')).toHaveAttribute('fill', 'var(--bg-canvas)');
    expect(mascots[0]).not.toHaveClass('ll-mascot--bounce');
    expect(screen.getByText('Sổ lỗi sai đang trống sạch')).toBeInTheDocument();
    expect(screen.getByText(t('components.mistakeBankPanel.empty'))).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t('components.mistakeBankPanel.emptyCta') }),
    ).toBeInTheDocument();
  });

  it('Phrasebook empty state shows the sleeping mascot and keeps its copy', () => {
    const { container } = render(<PhrasebookPanel />);
    const mascots = container.querySelectorAll('svg.ll-mascot');
    expect(mascots).toHaveLength(1);
    expect(mascots[0]).toHaveAttribute('aria-hidden', 'true');
    expect(mascots[0].querySelector('path')).toHaveAttribute('fill', 'var(--bg-canvas)');
    expect(mascots[0]).not.toHaveClass('ll-mascot--bounce');
    expect(screen.getByText('Sổ tay cụm câu đắt giá đang sẵn sàng')).toBeInTheDocument();
    expect(screen.getByText(t('components.phrasebookPanel.empty'))).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t('components.phrasebookPanel.emptyCta') }),
    ).toBeInTheDocument();
  });
});
