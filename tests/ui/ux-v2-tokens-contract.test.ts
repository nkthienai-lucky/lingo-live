/**
 * WP-1.1 contract tests: design tokens v2, CSS foundations, boot shell, manifest and icons
 * (UX-DS-01/04/05/09/10/11/12/14/15/16/17/18/19/21/28/30, UX-XC-06/14/16/42/43/45).
 * Pure file/CSS assertions: no component rendering, no browser.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

const TOKENS_CSS = read('src/ui/styles/tokens.css');
const INDEX_HTML = read('index.html');
const VITE_CONFIG = read('vite.config.ts');
const FONTS_CSS_PATH = 'src/ui/styles/fonts.css';
const FONTS_CSS = existsSync(resolve(ROOT, FONTS_CSS_PATH))
  ? read(FONTS_CSS_PATH).replace(/\/\*[\s\S]*?\*\//g, '')
  : '';

/** Strip comments so assertions never match documentation text. */
const CSS = TOKENS_CSS.replace(/\/\*[\s\S]*?\*\//g, '');

function declarations(body: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    map.set(m[1], m[2].replace(/\s+/g, ' ').trim());
  }
  return map;
}

/** Body of the first top-level block whose selector text starts with `selector` (no nested braces). */
function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(selector);
  if (start === -1) throw new Error(`rule not found: ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

/** Every innermost rule with its enclosing at-rule / block preludes (outermost first). */
function leafRules(css: string): Array<{ selector: string; body: string; ancestors: string[] }> {
  const out: Array<{ selector: string; body: string; ancestors: string[] }> = [];
  const stack: Array<{ prelude: string; start: number; leaf: boolean }> = [];
  let mark = 0;
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '{') {
      if (stack.length > 0) stack[stack.length - 1].leaf = false;
      stack.push({
        prelude: css.slice(mark, i).replace(/\s+/g, ' ').trim(),
        start: i + 1,
        leaf: true,
      });
      mark = i + 1;
    } else if (ch === '}') {
      const block = stack.pop();
      if (block?.leaf) {
        out.push({
          selector: block.prelude,
          body: css.slice(block.start, i),
          ancestors: stack.map((b) => b.prelude),
        });
      }
      mark = i + 1;
    } else if (ch === ';' && (stack.length === 0 || !stack[stack.length - 1].leaf)) {
      mark = i + 1;
    }
  }
  return out;
}

/** WCAG relative luminance of a `#rrggbb` token value. */
function hexLuminance(value: string | undefined): number {
  const hex = /^#([0-9a-f]{6})$/i.exec(value ?? '');
  if (!hex) throw new Error(`not a #rrggbb colour: ${value}`);
  const n = parseInt(hex[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const sharedRoot = (() => {
  const idx = CSS.search(/^:root\s*\{/m);
  return idx === -1 ? new Map<string, string>() : declarations(ruleBody(CSS.slice(idx), ':root'));
})();
// Light is the default palette (`:root`, also the explicit choice); dark is explicit or `system`.
const lightBlock = declarations(ruleBody(CSS, ":root,\n[data-theme='light']"));
const darkBlock = declarations(ruleBody(CSS, "[data-theme='dark']"));

describe('UX-DS-12/17/19/21 token scales (theme-independent :root block)', () => {
  it('defines the layering scale', () => {
    for (const [name, value] of Object.entries({
      '--layer-sticky': '30',
      '--layer-nav': '40',
      '--layer-modal': '50',
      '--layer-popover': '60',
      '--layer-toast': '70',
    })) {
      expect(sharedRoot.get(name), name).toBe(value);
    }
  });

  it('defines motion durations and zeroes them for prefers-reduced-motion', () => {
    for (const name of ['--dur-instant', '--dur-fast', '--dur-base', '--dur-slow']) {
      expect(sharedRoot.get(name), name).toMatch(/^\d+ms$/);
    }
    const reduced = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*)\}\s*$/.exec(CSS)?.[1];
    expect(reduced).toBeDefined();
    for (const name of ['--dur-instant', '--dur-fast', '--dur-base', '--dur-slow']) {
      expect(reduced, name).toMatch(new RegExp(`${name}\\s*:\\s*0ms`));
    }
  });

  it("mirrors the reduced-motion rules under :root[data-motion='reduce'] (Settings override)", () => {
    const block = /:root\[data-motion='reduce'\]\s*\{([^}]*)\}/.exec(CSS)?.[1];
    expect(block).toBeDefined();
    for (const name of ['--dur-instant', '--dur-fast', '--dur-base', '--dur-slow']) {
      expect(block, name).toMatch(new RegExp(`${name}\\s*:\\s*0ms`));
    }
    expect(CSS).toMatch(/:root\[data-motion='reduce'\] \.lingo-modal-in/);
    expect(CSS).toMatch(
      /:root\[data-motion='reduce'\] \*,[\s\S]*?animation-duration:\s*0\.01ms !important/,
    );
  });

  it('defines safe-area, hit-target and focus tokens', () => {
    expect(sharedRoot.get('--hit-min')).toBe('44px');
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(sharedRoot.get(`--safe-${side}`), side).toBe(`env(safe-area-inset-${side}, 0px)`);
    }
    expect(sharedRoot.get('--focus-width')).toBe('2px');
    expect(sharedRoot.get('--focus-offset')).toBe('2px');
  });

  it('defines on-colour pairs for every solid fill (UX-DS-01)', () => {
    for (const name of [
      '--on-accent',
      '--on-success',
      '--on-danger',
      '--state-success-solid',
      '--state-danger-solid',
    ]) {
      expect(sharedRoot.has(name), name).toBe(true);
    }
  });

  it('defines a themed scrim, inset highlight and strong control border (UX-DS-19, UX-DS-05)', () => {
    for (const name of ['--scrim', '--ring-inset-highlight', '--border-control-strong']) {
      expect(darkBlock.has(name), `dark ${name}`).toBe(true);
      expect(lightBlock.has(name), `light ${name}`).toBe(true);
    }
  });

  it('defines the v3 sticker-warm tokens in both themes (WP-1.5a1)', () => {
    const themed = [
      '--ink',
      '--on-ink',
      '--highlight',
      '--accent-strong',
      '--sticker-shadow-color',
      '--sticker-border-color',
      ...['talk', 'sound', 'exam', 'reflex'].flatMap((f) => [
        `--family-${f}-bg`,
        `--family-${f}-fg`,
      ]),
    ];
    for (const name of themed) {
      expect(lightBlock.has(name), `light ${name}`).toBe(true);
      expect(darkBlock.has(name), `dark ${name}`).toBe(true);
    }
    expect(sharedRoot.get('--border-sticker')).toBe('2px');
    expect(sharedRoot.get('--on-accent')).toBe('#1e2a44');
    expect(lightBlock.get('--on-ink')).toBe('#ffffff');
    expect(lightBlock.get('--sticker-shadow-color')).toBe('#1e2a44');
    expect(lightBlock.get('--sticker-border-color')).toBe('#1e2a44');
    // Offsets are theme-independent; the colour var resolves per theme on <html>.
    expect(sharedRoot.get('--shadow-sticker')).toBe('3px 3px 0 var(--sticker-shadow-color)');
    expect(sharedRoot.get('--shadow-sticker-lg')).toBe('4px 4px 0 var(--sticker-shadow-color)');
    expect(sharedRoot.get('--shadow-sticker-pressed')).toBe(
      '1px 1px 0 var(--sticker-shadow-color)',
    );
    // A black offset shadow is invisible on navy: dark uses a lighter ink and a cream border.
    const darkCanvas = hexLuminance(darkBlock.get('--bg-canvas'));
    expect(hexLuminance(darkBlock.get('--sticker-shadow-color'))).toBeGreaterThan(darkCanvas);
    expect(hexLuminance(darkBlock.get('--sticker-border-color'))).toBeGreaterThan(
      hexLuminance(darkBlock.get('--bg-surface')),
    );
  });

  it('uses the v3 light palette values (global constraints)', () => {
    for (const [name, value] of Object.entries({
      '--bg-canvas': '#f6f0e4',
      '--bg-surface': '#ffffff',
      '--ink': '#1e2a44',
      '--text-primary': '#1e2a44',
      '--text-secondary': '#475069',
      '--accent-solid-bg': '#ff7a45',
      '--accent-text': '#c2410c',
      '--accent-strong': '#c2410c',
      '--highlight': '#ffc94d',
    })) {
      expect(lightBlock.get(name), name).toBe(value);
    }
  });

  it('keeps tokens.css and index.html free of light-dark() and @font-face', () => {
    expect(CSS).not.toContain('light-dark(');
    expect(CSS).not.toContain('@font-face');
    expect(INDEX_HTML).not.toContain('@font-face');
    expect(FONTS_CSS).not.toContain('light-dark(');
  });
});

describe('WP-1.5a1 Nunito display font (spec §5.2, ADR-004 exception)', () => {
  const faces = [...FONTS_CSS.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const nunitoFaces = faces.filter((body) => /font-family:\s*'Nunito';/.test(body));

  it('declares only Nunito faces, Latin/Vietnamese ranges, in fonts.css', () => {
    const families = [...FONTS_CSS.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]);
    expect(new Set(families)).toEqual(new Set(['Nunito', 'Nunito Fallback']));
    expect(FONTS_CSS).toMatch(/font-display:\s*swap/);
    expect(FONTS_CSS).not.toMatch(/U\+(4E00|3040|30A0|AC00)/i); // no CJK / kana / hangul
  });

  it('ships exactly one weight (800, normal) as two self-hosted woff2 subsets', () => {
    expect(nunitoFaces).toHaveLength(2);
    const urls = nunitoFaces.map((body) => /url\('([^']+)'\)\s*format\('woff2'\)/.exec(body)?.[1]);
    expect(urls).toEqual([
      '../../assets/fonts/nunito-latin-800-normal.woff2',
      '../../assets/fonts/nunito-vietnamese-800-normal.woff2',
    ]);
    for (const body of nunitoFaces) {
      expect(body).toMatch(/font-weight:\s*800;/);
      expect(body).toMatch(/font-style:\s*normal;/);
      expect(body).toMatch(/font-display:\s*swap;/);
      expect(body).not.toMatch(/https?:/); // self-hosted only (CSP default-src 'self')
    }
    for (const url of urls) {
      expect(existsSync(resolve(ROOT, 'src/ui/styles', url ?? '')), url).toBe(true);
    }
    expect(existsSync(resolve(ROOT, 'src/assets/fonts/OFL.txt'))).toBe(true);
  });

  it('uses the fontsource latin + vietnamese unicode-ranges verbatim (no latin-ext)', () => {
    // fontsource 5.3.1 unicode.json values (Prettier only re-wraps them; compare without spaces).
    const ranges = nunitoFaces.map((body) =>
      /unicode-range:\s*([^;]+);/.exec(body)?.[1].replace(/\s+/g, ''),
    );
    expect(ranges).toEqual([
      'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
      'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
    ]);
  });

  it('has a metric-matched local Arial Bold fallback and no preload', () => {
    const fallback = faces.find((body) => /font-family:\s*'Nunito Fallback';/.test(body)) ?? '';
    // Real bold face (no faux bold) sized to Nunito 800 over Arial Bold's average advance.
    expect(fallback).toMatch(/src:\s*local\('Arial Bold'\),\s*local\('Arial-BoldMT'\);/);
    expect(fallback).toMatch(/font-weight:\s*800;/);
    expect(fallback).toMatch(/size-adjust:\s*100\.11%;/);
    expect(fallback).toMatch(/ascent-override:\s*100\.99%;/);
    expect(fallback).toMatch(/descent-override:\s*35\.26%;/);
    expect(INDEX_HTML).not.toMatch(/rel="preload"[^>]*font|as="font"/);
  });

  it('limits the fallback to the union of the Nunito ranges (other scripts fall to system-ui)', () => {
    const codepoints = (body: string) => {
      const set = new Set<number>();
      const list = /unicode-range:\s*([^;]+);/.exec(body)?.[1] ?? '';
      for (const m of list.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)) {
        const from = parseInt(m[1], 16);
        for (let cp = from; cp <= parseInt(m[2] ?? m[1], 16); cp += 1) set.add(cp);
      }
      return set;
    };
    const fallback = faces.find((body) => /font-family:\s*'Nunito Fallback';/.test(body)) ?? '';
    const union = new Set(nunitoFaces.flatMap((body) => [...codepoints(body)]));
    expect(union.size).toBeGreaterThan(256);
    expect([...codepoints(fallback)].sort((a, b) => a - b)).toEqual(
      [...union].sort((a, b) => a - b),
    );
  });

  it('is imported before tokens.css in main.tsx', () => {
    const main = read('src/main.tsx');
    const fonts = main.indexOf("import './ui/styles/fonts.css';");
    expect(fonts).toBeGreaterThan(-1);
    expect(fonts).toBeLessThan(main.indexOf("import './ui/styles/tokens.css';"));
  });

  it('exposes --font-display in the shared :root block', () => {
    expect(sharedRoot.get('--font-display')).toBe(
      "'Nunito', 'Nunito Fallback', system-ui, sans-serif",
    );
  });

  it('applies the display font to headings, .ll-display and the primary button', () => {
    const base = /@layer base\s*\{([\s\S]*?)\n\}/.exec(CSS)?.[1] ?? '';
    expect(base).toMatch(
      /h1,\s*h2,\s*h3,\s*\.ll-display\s*\{[^}]*font-family:\s*var\(--font-display\)/,
    );
    const components = /@layer components\s*\{([\s\S]*?)\n\}/.exec(CSS)?.[1] ?? '';
    expect(ruleBody(components, '.ll-btn--primary {')).toContain(
      'font-family: var(--font-display)',
    );
  });

  it('never applies the display font to CJK', () => {
    expect(CSS).toMatch(/:lang\(zh\)[^{]*\{[^}]*font-family/); // existing CJK rule still wins
    // Unlayered declarations beat every @layer, whatever the specificity: the display font must
    // only be set inside a layer, and every CJK :lang() font-family rule must stay unlayered so it
    // wins for h1/h2/h3/.ll-display/.ll-btn--primary inside zh / zh-Hant / ja / ko content.
    const rules = leafRules(CSS);
    const display = rules.filter((r) => r.body.includes('var(--font-display)'));
    expect(display.map((r) => r.selector)).toEqual(['h1, h2, h3, .ll-display', '.ll-btn--primary']);
    for (const rule of display) {
      expect(
        rule.ancestors.some((a) => a.startsWith('@layer')),
        rule.selector,
      ).toBe(true);
    }
    for (const lang of ['zh', 'zh-Hant', 'ja', 'ko']) {
      const cjk = rules.find(
        (r) => r.selector.includes(`:lang(${lang})`) && /font-family:/.test(r.body),
      );
      expect(cjk, lang).toBeDefined();
      expect(cjk?.ancestors, lang).toEqual([]);
      expect(cjk?.body, lang).not.toContain('--font-display');
    }
  });
});

describe('UX-DS-04/12/16/18 base layer', () => {
  it('uses a user-scalable root font size (percentage, never px)', () => {
    expect(CSS).toMatch(/html\s*\{[^}]*font-size:\s*100%/);
    expect(CSS).not.toMatch(/font-size:\s*16px/);
  });

  it('keeps scrolled-to focus targets clear of sticky chrome (UX-XC-14)', () => {
    expect(CSS).toMatch(/scroll-padding-top:\s*calc\([^;]*var\(--safe-top\)/);
    expect(CSS).toMatch(/scroll-padding-bottom:\s*calc\([^;]*var\(--safe-bottom\)/);
  });

  it('keeps focus visible under Forced Colors via a real outline', () => {
    const forced = /@media \(forced-colors: active\)\s*\{([\s\S]*?)\n\}/.exec(CSS)?.[1] ?? '';
    expect(forced).toContain('.lingo-focusable:focus-visible');
    expect(forced).toContain('.lingo-field:focus');
    expect(forced).toMatch(/outline:\s*var\(--focus-width\) solid CanvasText/);
  });

  it('never removes the outline entirely for the shared focus classes', () => {
    expect(ruleBody(CSS, '.lingo-focusable:focus-visible')).not.toMatch(/outline:\s*none/);
    expect(ruleBody(CSS, '.lingo-field:focus')).not.toMatch(/outline:\s*none/);
  });

  it('applies control border strong + hover to the shared field class (UX-DS-05)', () => {
    expect(ruleBody(CSS, '.lingo-field,\n.ll-input {')).toContain('var(--border-control-strong)');
  });

  it('exposes dvh fallbacks (UX-DS-18)', () => {
    expect(CSS).toMatch(/\.min-h-app\s*\{[^}]*100vh;[^}]*100dvh/);
    expect(CSS).toMatch(/\.h-app\s*\{[^}]*100vh;[^}]*100dvh/);
  });

  it('expands small hit targets without changing visual size (UX-DS-09)', () => {
    expect(CSS).toContain('.lingo-hit');
    expect(ruleBody(CSS, '.lingo-hit::after')).toContain('var(--hit-min)');
  });
});

describe('UX-DS-14/15 CJK typography and ruby', () => {
  it('uses :lang() so zh-TW / zh-Hant / custom languages are covered', () => {
    expect(CSS).not.toMatch(/\[lang=['"]?(zh|ja|ko)/);
    for (const lang of ['zh', 'ja', 'ko']) expect(CSS).toContain(`:lang(${lang})`);
  });

  it('adds only system font names (plus --font-display) and disables synthetic bold/italic for CJK', () => {
    expect(CSS).toMatch(/:lang\(zh\)[^}]*Noto Sans SC/);
    // The only webfont is the Latin/Vietnamese display face; named CJK fonts are system-only.
    expect(FONTS_CSS).not.toMatch(/Noto|PingFang|Hiragino|YaHei|Gothic|Han Sans|Malgun/);
    expect(CSS.match(/var\(--font-display\)/g)?.length ?? 0).toBeGreaterThan(0);
    expect(CSS).toMatch(/:lang\(ja\)[^}]*line-height:\s*1\.8/);
    expect(CSS).toMatch(/font-synthesis:\s*none/);
  });

  it('floors <rt> at 11px in rem and drops the dead ruby_ast selector', () => {
    expect(CSS).toMatch(/rt\s*\{[^}]*font-size:\s*max\(0\.6875em,\s*0\.6875rem\)/);
    expect(CSS).not.toContain('ruby_ast');
  });
});

describe('UX-DS-11/28 token hygiene', () => {
  it('declares the two dark blocks identically (drift guard)', () => {
    const system = declarations(ruleBody(CSS, ":root[data-theme='system']"));
    expect([...system.entries()]).toEqual([...darkBlock.entries()]);
  });

  it('applies the dark palette for `system` only under a dark OS preference', () => {
    expect(CSS).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s*:root\[data-theme='system'\] \{/,
    );
    expect(CSS).not.toContain('prefers-color-scheme: light');
  });

  it('does not repeat theme-independent tokens inside the theme blocks', () => {
    for (const name of sharedRoot.keys()) {
      expect(darkBlock.has(name), `dark duplicates ${name}`).toBe(false);
      expect(lightBlock.has(name), `light duplicates ${name}`).toBe(false);
    }
  });
});

describe('WP-1.3 component class contract (@layer components)', () => {
  const classes = [
    '.ll-btn',
    '.ll-btn--primary',
    '.ll-btn--secondary',
    '.ll-btn--ghost',
    '.ll-btn--danger',
    '.ll-btn--success',
    '.ll-btn--sm',
    '.ll-btn--md',
    '.ll-btn--lg',
    '.ll-icon-btn',
    '.ll-input',
    '.ll-badge',
    '.ll-badge--info',
    '.ll-badge--success',
    '.ll-badge--warning',
    '.ll-badge--danger',
    '.ll-badge--neutral',
    '.ll-card',
    '.ll-card--interactive',
    '.lingo-hit',
  ];

  it('defines every class WP-1.3 will use', () => {
    const layer = /@layer components\s*\{([\s\S]*?)\n\}/.exec(CSS)?.[1] ?? '';
    for (const cls of classes) {
      expect(layer, cls).toMatch(new RegExp(`${cls.replace('.', '\\.')}[\\s,{:]`));
    }
  });

  it('solid button variants use their --on-* text token', () => {
    expect(ruleBody(CSS, '.ll-btn--primary {')).toContain('var(--on-accent)');
    expect(ruleBody(CSS, '.ll-btn--danger {')).toContain('var(--on-danger)');
    expect(ruleBody(CSS, '.ll-btn--success {')).toContain('var(--on-success)');
  });

  it('text inputs are 16px on mobile to stop iOS zoom (UX-DS-08)', () => {
    expect(CSS).toMatch(
      /@media \(max-width: 639\.98px\)[^{]*\{[\s\S]*?\.ll-input\s*\{[^}]*font-size:\s*1rem/,
    );
  });
});

/** Body of the block opened right after `prelude`, nested braces included. */
function blockBody(css: string, prelude: string): string {
  const start = css.indexOf(prelude);
  if (start === -1) throw new Error(`block not found: ${prelude}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}' && (depth -= 1) === 0) return css.slice(open + 1, i);
  }
  throw new Error(`unbalanced block: ${prelude}`);
}

const reducedMotionMediaBlock = (css: string) =>
  blockBody(css, '@media (prefers-reduced-motion: reduce)');

/** Every top-level rule of the Settings override (`:root[data-motion='reduce'] …`). */
const dataMotionReduceBlock = (css: string) =>
  leafRules(css)
    .filter((r) => r.ancestors.length === 0 && r.selector.startsWith(":root[data-motion='reduce']"))
    .map((r) => `${r.selector} {${r.body}}`)
    .join('\n');

describe('UX-1.5 sticker class contract (spec §5.3/§5.4, opt-in)', () => {
  const STICKER_CLASSES = [
    '.ll-card--sticker',
    '.ll-card--ink',
    '.ll-btn--sticker',
    '.ll-badge--family-talk',
    '.ll-badge--family-sound',
    '.ll-badge--family-exam',
    '.ll-badge--family-reflex',
    '.ll-highlight',
    '.ll-mascot--bounce',
  ];
  const layer = /@layer components\s*\{([\s\S]*?)\n\}/.exec(CSS)?.[1] ?? '';

  it('defines every UX-1.5 sticker class', () => {
    for (const c of STICKER_CLASSES) expect(CSS).toContain(c);
  });

  it('keeps the sticker classes in @layer components (Tailwind utilities still win)', () => {
    for (const c of STICKER_CLASSES.filter((cls) => !cls.startsWith('.ll-mascot'))) {
      expect(layer, c).toMatch(new RegExp(`${c.replace('.', '\\.')}[\\s,{:.]`));
    }
  });

  it('removes sticker press translation and mascot motion under reduced motion', () => {
    for (const block of [reducedMotionMediaBlock(CSS), dataMotionReduceBlock(CSS)]) {
      expect(block).toMatch(/\.ll-btn--sticker:active[^{]*\{[^}]*transform:\s*none/);
      expect(block).toMatch(/\.ll-mascot--bounce[^{]*\{[^}]*animation:\s*none/);
    }
  });

  it('does not restyle the existing primary/secondary variants with sticker shadows', () => {
    expect(ruleBody(CSS, '.ll-btn--primary')).not.toContain('--shadow-sticker');
    expect(ruleBody(CSS, '.ll-btn--secondary')).not.toContain('--shadow-sticker');
    expect(ruleBody(CSS, '.ll-btn--primary')).not.toContain('--border-sticker');
    expect(ruleBody(CSS, '.ll-btn--secondary')).not.toContain('--border-sticker');
  });

  it('draws the sticker border + offset shadow, and the pressed state on buttons', () => {
    const border = /border:\s*var\(--border-sticker\) solid var\(--sticker-border-color\)/;
    const rules = leafRules(layer);
    const rule = (sel: string) => rules.filter((r) => r.selector.split(', ').includes(sel));
    for (const sel of ['.ll-card--sticker', '.ll-card--ink', '.ll-btn--sticker']) {
      expect(
        rule(sel).some((r) => border.test(r.body)),
        sel,
      ).toBe(true);
    }
    for (const sel of ['.ll-card--sticker', '.ll-btn--sticker']) {
      expect(
        rule(sel).some((r) => /box-shadow:\s*var\(--shadow-sticker\)/.test(r.body)),
        sel,
      ).toBe(true);
    }
    const pressed = rules.find((r) => r.selector.startsWith('.ll-btn--sticker:active'));
    expect(pressed?.body).toMatch(/transform:\s*translate\(2px,\s*2px\)/);
    expect(pressed?.body).toMatch(/box-shadow:\s*var\(--shadow-sticker-pressed\)/);
  });

  it('keeps the sticker border colour on hover (button, sticker card and ink card)', () => {
    const rules = leafRules(layer);
    const hover = (sel: string) =>
      rules
        .filter((r) => r.selector.split(', ').includes(sel))
        .map((r) => r.body)
        .join('\n');
    for (const sel of [
      '.ll-btn--sticker:hover:not(:disabled)',
      '.ll-card--sticker.ll-card--interactive:hover',
      '.ll-card--ink.ll-card--interactive:hover',
    ]) {
      expect(hover(sel), sel).toMatch(/border-color:\s*var\(--sticker-border-color\)/);
    }
  });

  it('paints the ink card, the family chips and the highlight from their tokens', () => {
    const rules = leafRules(layer);
    const body = (sel: string) =>
      rules
        .filter((r) => r.selector.split(', ').includes(sel))
        .map((r) => r.body)
        .join('\n');
    expect(body('.ll-card--ink')).toMatch(/background-color:\s*var\(--ink\)/);
    expect(body('.ll-card--ink')).toMatch(/color:\s*var\(--on-ink\)/);
    for (const family of ['talk', 'sound', 'exam', 'reflex']) {
      const chip = body(`.ll-badge--family-${family}`);
      expect(chip, family).toContain(`var(--family-${family}-bg)`);
      expect(chip, family).toContain(`var(--family-${family}-fg)`);
    }
    const highlight = body('.ll-highlight');
    expect(highlight).toMatch(/background-color:\s*var\(--highlight\)/);
    expect(highlight).toMatch(/color:\s*var\(--ink\)/);
    expect(highlight).toMatch(/border-radius:\s*4px/);
    expect(highlight).toMatch(/padding-inline:\s*0\.2em/);
  });

  it('animates the mascot with CSS keyframes only', () => {
    expect(CSS).toMatch(/@keyframes lingo-mascot-bounce\s*\{/);
    expect(ruleBody(CSS, '.ll-mascot--bounce {')).toMatch(/animation:\s*lingo-mascot-bounce\b/);
    expect(CSS).toMatch(/\.ll-mascot\s*\{/);
  });
});

describe('Tailwind @theme inline utilities (UX-DS-12, token shortening)', () => {
  it('generates the contract utilities from the real stylesheet', async () => {
    const { compile } = await import('@tailwindcss/node');
    const compiler = await compile(TOKENS_CSS, {
      base: dirname(resolve(ROOT, 'src/ui/styles/tokens.css')),
      onDependency: () => {},
    });
    const candidates = [
      'text-2xs',
      'bg-canvas',
      'bg-surface',
      'bg-elevated',
      'bg-recessed',
      'text-fg',
      'text-fg-muted',
      'text-accent',
      'border-control-strong',
      'bg-success-solid',
      'text-on-success',
      'z-modal',
      'z-popover',
      'z-toast',
      'rounded-control',
      'rounded-card',
    ];
    const out = compiler.build(candidates);
    for (const cls of candidates) {
      expect(out, cls).toContain(`.${cls}`);
    }
    expect(out).toMatch(/\.text-2xs\s*\{[^}]*font-size:\s*0\.75rem/);
    expect(out).toMatch(/\.z-modal\s*\{[^}]*z-index:\s*var\(--layer-modal\)/);
  });
});

describe('UX-DS-10/30, UX-XC-42/43 index.html boot shell', () => {
  const metaTags = INDEX_HTML.match(/<meta\b[^>]*>/g) ?? [];

  it('has one theme-color meta matching the default (light) --bg-canvas, not media-scoped', () => {
    // Light is the default even on a dark OS; theme-boot.js and App repaint it for dark / system.
    const themeMetas = metaTags.filter((m) => /name="theme-color"/.test(m));
    expect(themeMetas).toHaveLength(1);
    expect(themeMetas[0]).not.toContain('media=');
    expect(themeMetas[0]).toContain(`content="${lightBlock.get('--bg-canvas')}"`);
  });

  it('declares the keyboard-resize viewport hint and iOS standalone metas', () => {
    const viewport = metaTags.find((m) => /name="viewport"/.test(m)) ?? '';
    expect(viewport).toContain('viewport-fit=cover');
    expect(viewport).toContain('interactive-widget=resizes-content');
    expect(metaTags.some((m) => /apple-mobile-web-app-status-bar-style/.test(m))).toBe(true);
    expect(metaTags.some((m) => /apple-mobile-web-app-title/.test(m))).toBe(true);
    expect(INDEX_HTML).toMatch(
      /<link rel="apple-touch-icon"[^>]*sizes="180x180"[^>]*apple-touch-icon-180\.png/,
    );
  });

  it('keeps CSP script-src self: no inline script, theme boot is a static file', () => {
    const scripts = INDEX_HTML.match(/<script\b[^>]*>[\s\S]*?<\/script>/g) ?? [];
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    for (const s of scripts) {
      expect(s).toMatch(/\bsrc="/);
      expect(
        s
          .replace(/<script\b[^>]*>/, '')
          .replace('</script>', '')
          .trim(),
      ).toBe('');
    }
    // Must be `defer`: a parser-blocking script in <head> delays LCP by ~1.2s on Lighthouse mobile
    // (measured 3.2s -> 1.95s). `defer` still runs before the module entry, so React never
    // renders with the wrong theme.
    expect(INDEX_HTML).toMatch(/<script defer src="\/theme-boot\.js"><\/script>/);
    expect(INDEX_HTML.indexOf('/theme-boot.js')).toBeLessThan(INDEX_HTML.indexOf('/src/main.tsx'));
  });

  it('boot skeleton palette equals the real tokens in both themes and honours data-theme', () => {
    const map: Record<string, string> = {
      '--ll-bg': '--bg-canvas',
      '--ll-surface': '--bg-surface',
      '--ll-text': '--text-primary',
      '--ll-muted': '--text-secondary',
      '--ll-brand-bg': '--tint-brand-bg',
      '--ll-brand-fg': '--accent-text',
    };
    const style = /<style>([\s\S]*?)<\/style>/.exec(INDEX_HTML)?.[1] ?? '';
    const lightBoot = declarations(ruleBody(style, ':root {'));
    const darkBoot = declarations(ruleBody(style, ":root[data-theme='dark']"));
    const systemDarkBoot = declarations(ruleBody(style, ":root[data-theme='system']"));
    for (const [bootVar, token] of Object.entries(map)) {
      expect(lightBoot.get(bootVar), `light ${bootVar}`).toBe(lightBlock.get(token));
      expect(darkBoot.get(bootVar), `dark ${bootVar}`).toBe(darkBlock.get(token));
      expect(systemDarkBoot.get(bootVar), `system dark ${bootVar}`).toBe(darkBlock.get(token));
    }
    expect(style).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s*:root\[data-theme='system'\] \{/,
    );
    expect(style).not.toContain('prefers-color-scheme: light');
    // Native controls match the skeleton before tokens.css loads.
    expect(ruleBody(style, ':root {')).toMatch(/color-scheme:\s*light/);
    expect(ruleBody(style, ":root[data-theme='dark']")).toMatch(/color-scheme:\s*dark/);
    expect(ruleBody(style, ":root[data-theme='system']")).toMatch(/color-scheme:\s*dark/);
    expect(style).toMatch(/\.ll-boot-shell\s*\{[^}]*100vh;[^}]*100dvh/);
    expect(style).toContain('safe-area-inset-top');
  });
});

describe('App CANVAS_FALLBACK (theme-color repaint before tokens resolve)', () => {
  it('matches the light and dark --bg-canvas tokens', () => {
    const app = read('src/App.tsx');
    const m = /const CANVAS_FALLBACK = \{ dark: '([^']+)', light: '([^']+)' \}/.exec(app);
    expect(m).not.toBeNull();
    expect(m?.[1]).toBe(darkBlock.get('--bg-canvas'));
    expect(m?.[2]).toBe(lightBlock.get('--bg-canvas'));
  });
});

describe('theme-boot.js (UX-DS-10: apply stored theme before first paint)', () => {
  const bootPath = 'public/theme-boot.js';
  const source = existsSync(resolve(ROOT, bootPath)) ? read(bootPath) : '';

  function run(stored: string | null | 'throw', osDark = false) {
    const attrs = new Map<string, string>();
    const metas = [{ content: 'x' }, { content: 'y' }];
    const sandbox = {
      matchMedia: (query: string) => ({
        matches: query === '(prefers-color-scheme: dark)' ? osDark : !osDark,
      }),
      localStorage: {
        getItem: (key: string) => {
          if (stored === 'throw') throw new Error('blocked');
          return key === 'lingo.theme.v1' ? stored : null;
        },
      },
      document: {
        documentElement: { setAttribute: (k: string, v: string) => attrs.set(k, v) },
        querySelectorAll: () => metas,
      },
    };
    runInNewContext(source, sandbox);
    return { attrs, metas };
  }

  it('sets data-theme and both theme-color metas for an explicit light theme', () => {
    const { attrs, metas } = run('light', true);
    expect(attrs.get('data-theme')).toBe('light');
    expect(metas.map((m) => m.content)).toEqual([
      lightBlock.get('--bg-canvas'),
      lightBlock.get('--bg-canvas'),
    ]);
  });

  it('sets data-theme and metas for an explicit dark theme', () => {
    const { attrs, metas } = run('dark');
    expect(attrs.get('data-theme')).toBe('dark');
    expect(metas.every((m) => m.content === darkBlock.get('--bg-canvas'))).toBe(true);
  });

  it('sets data-theme=system for a stored system preference', () => {
    expect(run('system').attrs.get('data-theme')).toBe('system');
    expect(run('system', true).attrs.get('data-theme')).toBe('system');
  });

  it('paints the theme-color metas for system from the OS preference', () => {
    const canvas = (osDark: boolean) => run('system', osDark).metas.map((m) => m.content);
    expect(canvas(true)).toEqual([darkBlock.get('--bg-canvas'), darkBlock.get('--bg-canvas')]);
    expect(canvas(false)).toEqual([lightBlock.get('--bg-canvas'), lightBlock.get('--bg-canvas')]);
  });

  it.each([[null], ['garbage']])(
    'leaves data-theme unset when nothing valid is stored (light default): %s',
    (v) => {
      const { attrs, metas } = run(v, true);
      expect(attrs.has('data-theme')).toBe(false);
      expect(metas.map((m) => m.content)).toEqual(['x', 'y']);
    },
  );

  it('never throws when localStorage is blocked', () => {
    expect(() => run('throw')).not.toThrow();
  });

  it('contains no network access and no key handling', () => {
    expect(source).not.toMatch(/fetch|XMLHttpRequest|apiKey|eval\(/);
  });
});

describe('UX-XC-45 manifest and icons', () => {
  const manifest = /manifest:\s*\{([\s\S]*?)\n {8}\},\n {8}workbox/.exec(VITE_CONFIG)?.[1] ?? '';
  // Light is the default theme (D9), so the install splash and title bar use the light canvas.
  const canvas = lightBlock.get('--bg-canvas');

  it('uses the light --bg-canvas for theme_color and background_color', () => {
    expect(manifest).toContain(`theme_color: '${canvas}'`);
    expect(manifest).toContain(`background_color: '${canvas}'`);
  });

  it('splits "any" and "maskable" icons instead of combining purposes', () => {
    expect(manifest).not.toContain('any maskable');
    expect(manifest.match(/purpose: 'any'/g)).toHaveLength(2);
    expect(manifest.match(/purpose: 'maskable'/g)).toHaveLength(2);
  });

  function pngSize(rel: string): [number, number] {
    const buf = readFileSync(resolve(ROOT, rel));
    expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  }

  it.each([
    ['public/icons/apple-touch-icon-180.png', 180],
    ['public/icons/icon-maskable-192.png', 192],
    ['public/icons/icon-maskable-512.png', 512],
  ])('%s exists at %ipx square', (rel, size) => {
    expect(existsSync(resolve(ROOT, rel))).toBe(true);
    expect(pngSize(rel)).toEqual([size, size]);
  });

  it('every manifest icon src exists on disk', () => {
    for (const m of manifest.matchAll(/src:\s*'\/(icons\/[^']+)'/g)) {
      expect(existsSync(resolve(ROOT, 'public', m[1])), m[1]).toBe(true);
    }
  });
});

describe('UX-DS-01 residual (carry-over e): StudyPath completed marker', () => {
  const src = read('src/ui/components/m3/StudyPathPanel.tsx');

  it('uses the solid success + on-success pair instead of white on --state-success', () => {
    expect(src).toContain('bg-[var(--state-success-solid)] text-[var(--on-success)]');
    expect(src).not.toMatch(/bg-\[var\(--state-success\)\]\s+text-white/);
  });
});

describe('primitives only use CSS custom properties that exist (no silently-unset tokens)', () => {
  const defined = new Set([...CSS.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const dirs = ['src/ui/components/ui', 'src/ui/components/mode'];
  const files = dirs.flatMap((dir) =>
    readdirSync(resolve(ROOT, dir))
      .filter((name) => name.endsWith('.tsx'))
      .map((name) => `${dir}/${name}`),
  );

  it('finds the primitive sources', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(files)('%s: every var(--x) without a fallback is defined in tokens.css', (rel) => {
    const src = read(rel);
    // Component-local properties (`[--alert-accent:...]`) are defined in the file itself.
    const local = new Set([...src.matchAll(/\[(--[\w-]+):/g)].map((m) => m[1]));
    const missing = [...src.matchAll(/var\((--[\w-]+)\s*\)/g)]
      .map((m) => m[1])
      .filter((name) => !defined.has(name) && !local.has(name));
    expect(missing).toEqual([]);
  });
});
