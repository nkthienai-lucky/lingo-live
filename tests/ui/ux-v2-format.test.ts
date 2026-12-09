import { afterEach, describe, expect, it } from 'vitest';
import { registerLocale, setLocale } from '../../src/locales';
import {
  formatBand,
  formatDate,
  formatNumber,
  formatPercent,
  formatRelativeTime,
} from '../../src/ui/utils/format';

afterEach(() => setLocale('vi'));

describe('format (UX-XC-23)', () => {
  it('formats numbers with the vi-VN grouping separator', () => {
    expect(formatNumber(4000)).toBe('4.000');
    expect(formatNumber(1234567)).toBe('1.234.567');
  });

  it('follows the active UI locale', () => {
    registerLocale('en', {});
    setLocale('en');
    expect(formatNumber(4000)).toBe('4,000');
  });

  it('keeps exam band scores with a dot decimal regardless of locale', () => {
    expect(formatBand(7.5)).toBe('7.5');
    expect(formatBand(6)).toBe('6.0');
  });

  it('formats percent and dates through cached Intl instances', () => {
    expect(formatPercent(0.256)).toBe('26%');
    const iso = formatDate(Date.UTC(2026, 11, 9, 12), { timeZone: 'UTC' });
    expect(iso).toContain('2026');
    expect(formatDate(0)).toBe(formatDate(0));
  });

  it('formats relative time with the largest fitting unit', () => {
    const now = Date.UTC(2026, 11, 9, 12);
    expect(formatRelativeTime(now - 3 * 3600_000, now)).toMatch(/3 giờ/);
    expect(formatRelativeTime(now - 3 * 86_400_000, now)).toMatch(/3 ngày/);
  });
});
