import { getLocale } from '../../locales';

const BCP47: Record<string, string> = { vi: 'vi-VN', en: 'en-US' };

/** BCP-47 tag for the active UI locale (`vi` → `vi-VN`). */
export function getFormatLocale(): string {
  const ui = getLocale();
  return BCP47[ui] ?? ui;
}

const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat>();

function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat>(
  kind: string,
  options: object | undefined,
  make: (locale: string) => T,
): T {
  const locale = getFormatLocale();
  const key = `${kind}|${locale}|${JSON.stringify(options ?? {})}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = make(locale);
    cache.set(key, hit);
  }
  return hit as T;
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return cached('n', options, (l) => new Intl.NumberFormat(l, options)).format(value);
}

/** `ratio` is 0..1 (`0.256` → `26%`). */
export function formatPercent(ratio: number): string {
  const opts: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 0 };
  return cached('p', opts, (l) => new Intl.NumberFormat(l, opts)).format(ratio);
}

/** Exam band scores keep a dot decimal in every locale (`7.5`), as printed on the real exams. */
export function formatBand(band: number): string {
  return band.toFixed(1);
}

export function formatDate(
  value: number | Date,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
  return cached('d', options, (l) => new Intl.DateTimeFormat(l, options)).format(value);
}

/** Date + time ("09/12/2026, 14:30:05") in the UI locale. */
export function formatDateTime(value: number | Date): string {
  return formatDate(value, { dateStyle: 'short', timeStyle: 'medium' });
}

/** Speech/BCP-47 tag used when a language profile does not declare one. */
export const FALLBACK_SPEECH_BCP47 = 'en-US';

const UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 31_536_000_000],
  ['month', 2_592_000_000],
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** "3 giờ trước" style label using the largest unit that fits. */
export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const rtf = cached(
    'r',
    { numeric: 'auto' },
    (l) => new Intl.RelativeTimeFormat(l, { numeric: 'auto' }),
  );
  const diff = timestamp - now;
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return rtf.format(Math.round(diff / 1000), 'second');
}
