/**
 * WP-1.5a2 colour guard: no hard-coded white text/thumbs on the light-orange accent.
 * Accent #FF7A45 with white text is 2.59:1 (fails WCAG AA), so text on an accent fill
 * must use `--on-accent`, and accent used only as an indicator must use `--accent-strong`.
 * Scans every `src/ui/**\/*.tsx` (including components/ui/), grouping each `className`
 * attribute value as one JSX element (plain string, template literal, cn(...) or ternary).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { relative, resolve, join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const UI_DIR = resolve(ROOT, 'src/ui');

/** White text is allowed only on these solid red/green/recording fills (contrast verified in tokens.css). */
const ALLOWED_WHITE_ON = ['--state-recording-btn', '--state-danger-solid', '--state-success-solid'];

/**
 * Explicit exceptions (file path relative to repo root -> reason). Empty by design: add an entry
 * only for white text over a photo or scrim, with a one-line reason.
 */
const WHITE_EXCEPTIONS: Record<string, string> = {};

interface ClassBlock {
  where: string;
  file: string;
  /** One group per rendered class set: static classes plus one ternary/logical branch. */
  groups: string[];
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (full.endsWith('.tsx')) out.push(full);
  }
  return out.sort();
}

/** Returns the text of the `{...}` expression starting at `open` (index of '{'), braces balanced. */
function braceBlock(src: string, open: number): { text: string; end: number } {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return { text: src.slice(open + 1, i), end: i };
    }
  }
  return { text: src.slice(open + 1), end: src.length };
}

/**
 * Splits one className value into per-render class sets. Each quoted literal is a branch of a
 * ternary/logical expression, so it is paired with the static text around it; a plain value is one group.
 */
function elementGroups(text: string): string[] {
  const lits = [...text.matchAll(/'([^']*)'|"([^"]*)"/g)].map((m) => m[1] ?? m[2]);
  const base = text.replace(/'[^']*'|"[^"]*"/g, ' ').replace(/[`${}]/g, ' ');
  return lits.length ? lits.map((lit) => `${base} ${lit}`) : [base];
}

/** Extracts every className attribute value in one file. */
function classNameBlocks(file: string, src: string): ClassBlock[] {
  const blocks: ClassBlock[] = [];
  const re = /\bclassName=/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const valueStart = m.index + m[0].length;
    const ch = src[valueStart];
    let text: string;
    if (ch === '"') {
      const close = src.indexOf('"', valueStart + 1);
      text = src.slice(valueStart + 1, close);
    } else if (ch === '{') {
      text = braceBlock(src, valueStart).text;
    } else {
      continue;
    }
    const line = src.slice(0, m.index).split('\n').length;
    blocks.push({
      where: `${relative(ROOT, file)}:${line}`,
      file: relative(ROOT, file),
      groups: elementGroups(text),
    });
  }
  return blocks;
}

const blocks: ClassBlock[] = walk(UI_DIR).flatMap((file) =>
  classNameBlocks(file, readFileSync(file, 'utf8')),
);

/** Accepted forms of the on-accent ink: the @theme alias (preferred) or the arbitrary var. */
const ON_ACCENT_TEXT = [/\btext-on-accent\b/, /\btext-\[var\(--on-accent\)\]/];
const ACCENT_FILL = /(?<![\w:-])bg-(accent-solid|\[var\(--accent-solid-bg\)\])(?![\w-])/;
/** Non-variant text colour utilities (no `hover:`/`disabled:` prefix). */
const BASE_TEXT_COLOR = /(?<![\w:-])text-(\S+)/g;

describe('WP-1.5a2 colour guard', () => {
  it('scans the whole src/ui tree, including components/ui', () => {
    expect(blocks.length).toBeGreaterThan(100);
    expect(blocks.some((b) => b.file.startsWith('src/ui/components/ui/'))).toBe(true);
  });

  it('never pairs text-white or bg-white with an accent fill in the same element', () => {
    const offenders = blocks
      .filter((b) =>
        b.groups.some(
          (g) =>
            /accent-solid-bg|accent-solid-hover/.test(g) && /\b(text-white|bg-white)\b/.test(g),
        ),
      )
      .map((b) => b.where);
    expect(
      offenders,
      'text-white/bg-white on accent: use text-[var(--on-accent)] / bg-[var(--bg-surface)]',
    ).toEqual([]);
  });

  it('uses text-white only on allowlisted solid fills (or documented exceptions)', () => {
    const offenders = blocks
      .filter(
        (b) =>
          !(b.file in WHITE_EXCEPTIONS) &&
          b.groups.some(
            (g) => /\btext-white\b/.test(g) && !ALLOWED_WHITE_ON.some((tok) => g.includes(tok)),
          ),
      )
      .map((b) => b.where);
    expect(
      offenders,
      'text-white must sit on --state-recording-btn / --state-danger-solid / --state-success-solid',
    ).toEqual([]);
  });

  it('has no bg-white thumb or surface outside documented exceptions', () => {
    const offenders = blocks
      .filter((b) => !(b.file in WHITE_EXCEPTIONS) && b.groups.some((g) => /\bbg-white\b/.test(g)))
      .map((b) => b.where);
    expect(
      offenders,
      'bg-white: use bg-[var(--bg-surface)] (thumbs on accent tracks included)',
    ).toEqual([]);
  });
  it('spells on-accent ink with an accepted form (text-on-accent or text-[var(--on-accent)])', () => {
    const offenders = blocks
      .filter((b) =>
        b.groups.some((g) => {
          if (!ACCENT_FILL.test(g)) return false;
          const inks = [...g.matchAll(BASE_TEXT_COLOR)].map((m) => `text-${m[1]}`);
          return inks.length > 0 && !inks.some((ink) => ON_ACCENT_TEXT.some((re) => re.test(ink)));
        }),
      )
      .map((b) => b.where);
    expect(offenders, 'accent fill with a non-on-accent base text colour').toEqual([]);
  });

  it('defines the Tailwind aliases used for on-accent and surface', () => {
    const tokens = readFileSync(resolve(UI_DIR, 'styles/tokens.css'), 'utf8');
    expect(tokens).toMatch(/--color-on-accent:\s*var\(--on-accent\)/);
    expect(tokens).toMatch(/--color-surface:\s*var\(--bg-surface\)/);
  });
});
