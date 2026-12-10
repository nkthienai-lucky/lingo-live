/**
 * Vietnamese UI dictionary assembled from per-namespace fragments (`src/locales/vi/<ns>.json`,
 * `PLAN-UX-V2` section 1.4). A fragment holds the body of one top-level namespace; `<ns>.entry.json`
 * holds the part of a namespace that entry code needs while `<ns>.json` stays lazy.
 *
 * Only EAGER fragments are imported here (entry chunk). LAZY fragments are imported by the small
 * register modules in `src/locales/lazy/` and so ship with the screen/modal chunks that render
 * them; each lazy screen/modal imports its register module first. `t()` stays synchronous: a screen
 * only renders after its chunk (and therefore its strings) is loaded. A lazy key that is not
 * registered yet resolves to the raw key, like any missing key. `tests/locales/ux-v2-lazy-fragments`
 * walks the import graph so a lazy key can neither leak into entry code nor go unregistered.
 *
 * Fragment                              Loaded with
 * ------------------------------------  ---------------------------------------------------------
 * app nav err errors exam screens       eager (App shell, Home, error surfaces, session helpers)
 * components.entry uxShell uxOverlay    eager (Home, SetupSheet, PWA banner, ErrorSurface, SelectField)
 * uxPrimitives                          eager (shared primitives; Home will use them)
 * uxDebrief.entry uxMic.entry           eager (background-grading toast/labels, mic device toast)
 * uxDrill                              lazy/drill.ts    Drill panels (m3/, m4/, Shadowing, Placement)
 * uxNav                                lazy/nav.ts      Nav layer, Explore, Review
 * uxHome.entry                         eager (Home shell: connect-key card, hub skeleton)
 * uxMode                               lazy/stage.ts    StageScreen exam/mode panels
 * uxOnboarding uxReview uxProgress      lazy (see lazy/*.ts)
 * uxPlatform                            lazy/platform.ts StageScreen, PWA install card
 * stageMic shortcuts retellMask         lazy/stage.ts    StageScreen (+ m4 stage panels)
 * uxStage uxMic
 * uxDebrief                             lazy/debrief.ts  DebriefScreen
 * debriefTrust                          lazy/debriefTrust.ts  DebriefScreen, LibraryScreen, progress chart
 * uxProgress                           lazy/progress.ts ReviewScreen charts/history, Debrief hero
 * uxSettings settingsRecovery           lazy/settings.ts SettingsScreen, KeyVaultModal, BYO/language modals
 * uxHome                                lazy/home.ts     Home hub, SetupSheet, AI exam modal
 * uxOnboarding                          lazy/onboarding.ts home key cards, wizard, trial, checklist, key vault, Warm-up, TPM
 */
import app from './vi/app.json';
import nav from './vi/nav.json';
import screens from './vi/screens.json';
import componentsEntry from './vi/components.entry.json';
import exam from './vi/exam.json';
import errors from './vi/errors.json';
import err from './vi/err.json';
import uxOverlay from './vi/uxOverlay.json';
import uxPrimitives from './vi/uxPrimitives.json';
import uxShell from './vi/uxShell.json';
import uxDebriefEntry from './vi/uxDebrief.entry.json';
import uxMicEntry from './vi/uxMic.entry.json';
import uxHomeEntry from './vi/uxHome.entry.json';
// Lazy fragments: types only here (erased at build); values live in `./lazy/*`.
import type settingsRecovery from './vi/settingsRecovery.json';
import type retellMask from './vi/retellMask.json';
import type stageMic from './vi/stageMic.json';
import type shortcuts from './vi/shortcuts.json';
import type debriefTrust from './vi/debriefTrust.json';
import type uxDrill from './vi/uxDrill.json';
import type uxMic from './vi/uxMic.json';
import type uxStage from './vi/uxStage.json';
import type uxDebrief from './vi/uxDebrief.json';
import type uxSettings from './vi/uxSettings.json';
import type uxPlatform from './vi/uxPlatform.json';
import type uxNav from './vi/uxNav.json';
import type components from './vi/components.json';
import type uxMode from './vi/uxMode.json';
import type uxHome from './vi/uxHome.json';
import type uxOnboarding from './vi/uxOnboarding.json';
import type uxReview from './vi/uxReview.json';
import type uxProgress from './vi/uxProgress.json';

/** Full key space (eager + lazy); drives `LocaleKey` so lazy keys stay type-checked. */
type ViDictionary = {
  settingsRecovery: typeof settingsRecovery;
  retellMask: typeof retellMask;
  app: typeof app;
  nav: typeof nav;
  screens: typeof screens;
  components: typeof components & typeof componentsEntry;
  stageMic: typeof stageMic;
  shortcuts: typeof shortcuts;
  exam: typeof exam;
  errors: typeof errors;
  debriefTrust: typeof debriefTrust;
  err: typeof err;
  uxOverlay: typeof uxOverlay;
  uxPrimitives: typeof uxPrimitives;
  uxShell: typeof uxShell;
  uxMic: typeof uxMic & typeof uxMicEntry;
  uxStage: typeof uxStage;
  uxDebrief: typeof uxDebrief & typeof uxDebriefEntry;
  uxSettings: typeof uxSettings;
  uxMode: typeof uxMode;
  uxDrill: typeof uxDrill;
  uxNav: typeof uxNav;
  uxHome: typeof uxHome & typeof uxHomeEntry;
  uxOnboarding: typeof uxOnboarding;
  uxReview: typeof uxReview;
  uxProgress: typeof uxProgress;
  uxPlatform: typeof uxPlatform;
};

/** Live `vi` dictionary: starts with the eager fragments and grows via `registerLocaleFragment`. */
const viDictionary = {} as ViDictionary;

type Primitive = string | number | boolean | null | undefined;

type DotPaths<T> = T extends Primitive
  ? never
  : {
      [K in Extract<keyof T, string>]: T[K] extends string
        ? K
        : T[K] extends Record<string, unknown>
          ? `${K}.${DotPaths<T[K]>}`
          : never;
    }[Extract<keyof T, string>];

export type LocaleKey = DotPaths<ViDictionary>;
/** Base of a `<base>_other` entry; callable as `t(base, { count })` for plural forms. */
export type PluralBaseKey = LocaleKey extends infer K
  ? K extends `${infer Base}_other`
    ? Base
    : never
  : never;
export type TranslationVars = Record<string, string | number>;

type Dictionary = Record<string, unknown>;
export type LocaleLoader = () => Promise<{ default: Dictionary }>;

type Tree = Record<string, unknown>;

function mergeFragment(target: Tree, source: Tree, path: string): void {
  for (const [name, value] of Object.entries(source)) {
    const where = path ? `${path}.${name}` : name;
    const existing = target[name];
    if (typeof value === 'object' && value !== null) {
      if (existing === undefined) {
        target[name] = {};
      } else if (typeof existing !== 'object' || existing === null) {
        throw new Error(`Locale fragment conflict at "${where}"`);
      }
      mergeFragment(target[name] as Tree, value as Tree, where);
    } else if (existing === undefined) {
      target[name] = value;
    } else if (existing !== value) {
      // Same rule as the fragment test: a key may be defined only once (re-registering an
      // identical fragment is a no-op, so lazy modules can run more than once safely).
      throw new Error(`Locale key "${where}" is already defined with a different value`);
    }
  }
}

/**
 * Registers a slice of the `vi` dictionary, `{ <namespace>: <body> }`, merging it deeply into the
 * live dictionary. Idempotent for identical content; a different value for an existing key throws.
 * Lazy screens call it (through `src/locales/lazy/*`) when their chunk loads.
 */
export function registerLocaleFragment(fragment: Dictionary): void {
  mergeFragment(viDictionary as unknown as Tree, fragment, '');
}

registerLocaleFragment({
  app,
  nav,
  screens,
  components: componentsEntry,
  exam,
  errors,
  err,
  uxOverlay,
  uxPrimitives,
  uxShell,
  uxDebrief: uxDebriefEntry,
  uxMic: uxMicEntry,
  uxHome: uxHomeEntry,
});

const DEFAULT_LOCALE = 'vi';
const dictionaries = new Map<string, Dictionary>([[DEFAULT_LOCALE, viDictionary]]);
let activeLocale = DEFAULT_LOCALE;

/**
 * Lazy loaders for non-default locales (`UX-XC-20`). Empty until an `en` bundle is authored;
 * a loader must use a dynamic `import()` so the locale never lands in the entry chunk.
 */
export const LOCALE_LOADERS: Record<string, LocaleLoader> = {};

/** Returns the currently active locale code (default `vi`). */
export function getLocale(): string {
  return activeLocale;
}

/** Registers (or replaces) the dictionary of a locale without activating it. */
export function registerLocale(locale: string, dictionary: Dictionary): void {
  dictionaries.set(locale, dictionary);
}

/** Activates a registered locale; unknown locales are ignored so the UI never loses its strings. */
export function setLocale(locale: string): void {
  if (dictionaries.has(locale)) {
    activeLocale = locale;
  }
}

/** Loads (via `LOCALE_LOADERS`) and activates `locale`; resolves `false` when it is unavailable. */
export async function loadLocale(locale: string): Promise<boolean> {
  if (!dictionaries.has(locale)) {
    const loader = LOCALE_LOADERS[locale];
    if (!loader) {
      return false;
    }
    try {
      registerLocale(locale, (await loader()).default);
    } catch {
      return false;
    }
  }
  setLocale(locale);
  return true;
}

function lookupPath(root: Dictionary, key: string): string | null {
  let current: unknown = root;
  for (const part of key.split('.')) {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      return null;
    }
    current = (current as Dictionary)[part];
  }
  return typeof current === 'string' ? current : null;
}

function lookup(key: string): string | null {
  const active = dictionaries.get(activeLocale);
  return (active ? lookupPath(active, key) : null) ?? lookupPath(viDictionary, key);
}

function pluralCategory(count: number): string {
  try {
    return new Intl.PluralRules(activeLocale).select(count);
  } catch {
    return 'other';
  }
}

/**
 * Resolves a type-safe UI translation key with optional `{{var}}` interpolation.
 * When `vars.count` is a number, `<key>_<category>` (`Intl.PluralRules`) then `<key>_other` win
 * over `<key>`. Missing keys fall back to the `vi` dictionary and finally to the raw `key`.
 */
export function t(key: LocaleKey | PluralBaseKey, vars?: TranslationVars): string {
  const count = vars?.count;
  const template =
    (typeof count === 'number'
      ? (lookup(`${key}_${pluralCategory(count)}`) ?? lookup(`${key}_other`))
      : null) ?? lookup(key);
  if (template === null) {
    return key;
  }
  if (!vars) {
    return template;
  }
  return template.replace(/\{\{(\w+)\}\}/g, (_match, varName: string) =>
    Object.hasOwn(vars, varName) ? String(vars[varName]) : `{{${varName}}}`,
  );
}

export { viDictionary };
