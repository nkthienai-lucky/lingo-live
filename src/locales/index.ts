import viDictionary from './vi.json';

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
export type TranslationVars = Record<string, string | number>;

function lookupPath(root: Record<string, unknown>, key: string): string | null {
  const parts = key.split('.');
  let current: unknown = root;
  for (const part of parts) {
    if (typeof current !== 'object' || current === null || !(part in current)) {
      return null;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : null;
}

/**
 * Resolves a type-safe Vietnamese UI translation key with optional `{{var}}` interpolation.
 * Falls back deterministically to the raw `key` string when missing at runtime.
 */
export function t(key: LocaleKey, vars?: TranslationVars): string {
  const template = lookupPath(viDictionary as unknown as Record<string, unknown>, key);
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
