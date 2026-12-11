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

  it('does not use light-dark() or @font-face (WebView + ADR-004)', () => {
    expect(CSS).not.toContain('light-dark(');
    expect(CSS).not.toContain('@font-face');
    expect(INDEX_HTML).not.toContain('@font-face');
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

  it('adds only system font names and disables synthetic bold/italic for CJK', () => {
    expect(CSS).toMatch(/:lang\(zh\)[^}]*Noto Sans SC/);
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
