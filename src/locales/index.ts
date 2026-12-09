import settingsRecovery from './vi/settingsRecovery.json';
import retellMask from './vi/retellMask.json';
import app from './vi/app.json';
import nav from './vi/nav.json';
import screens from './vi/screens.json';
import components from './vi/components.json';
import stageMic from './vi/stageMic.json';
import shortcuts from './vi/shortcuts.json';
import exam from './vi/exam.json';
import errors from './vi/errors.json';
import debriefTrust from './vi/debriefTrust.json';
import err from './vi/err.json';
import uxOverlay from './vi/uxOverlay.json';
import uxPrimitives from './vi/uxPrimitives.json';
import uxShell from './vi/uxShell.json';
import uxMic from './vi/uxMic.json';
import uxStage from './vi/uxStage.json';
import uxDebrief from './vi/uxDebrief.json';
import uxSettings from './vi/uxSettings.json';
import uxMode from './vi/uxMode.json';
import uxDrill from './vi/uxDrill.json';
import uxNav from './vi/uxNav.json';
import uxHome from './vi/uxHome.json';
import uxOnboarding from './vi/uxOnboarding.json';
import uxReview from './vi/uxReview.json';
import uxProgress from './vi/uxProgress.json';
import uxPlatform from './vi/uxPlatform.json';

/**
 * Vietnamese UI dictionary assembled from per-namespace fragments (`src/locales/vi/<ns>.json`,
 * `PLAN-UX-V2` §1.4). Each fragment file holds the body of one top-level namespace, so a work
 * package only touches its own file. Imports stay static: the default locale is part of the entry.
 */
const viDictionary = {
  settingsRecovery,
  retellMask,
  app,
  nav,
  screens,
  components,
  stageMic,
  shortcuts,
  exam,
  errors,
  debriefTrust,
  err,
  uxOverlay,
  uxPrimitives,
  uxShell,
  uxMic,
  uxStage,
  uxDebrief,
  uxSettings,
  uxMode,
  uxDrill,
  uxNav,
  uxHome,
  uxOnboarding,
  uxReview,
  uxProgress,
  uxPlatform,
};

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

export type LocaleKey = DotPaths<typeof viDictionary>;
/** Base of a `<base>_other` entry; callable as `t(base, { count })` for plural forms. */
export type PluralBaseKey = LocaleKey extends infer K
  ? K extends `${infer Base}_other`
    ? Base
    : never
  : never;
export type TranslationVars = Record<string, string | number>;

type Dictionary = Record<string, unknown>;
export type LocaleLoader = () => Promise<{ default: Dictionary }>;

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
