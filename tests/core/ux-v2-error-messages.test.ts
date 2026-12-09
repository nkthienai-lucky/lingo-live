import { describe, expect, it } from 'vitest';
import { createAppError, ERROR_CATALOG, type LingoErrorCode } from '../../src/core/errors/AppError';
import { t, type LocaleKey } from '../../src/locales';
import {
  formatUiError,
  formatUiErrorParts,
  resolveErrorMessage,
} from '../../src/ui/utils/formatUiError';

const CODES = Object.keys(ERROR_CATALOG) as LingoErrorCode[];

describe('UX v2 error message catalog (UX-XC-19, UX-XC-30)', () => {
  it('has a non-empty err.* locale entry for every LingoErrorCode messageKey', () => {
    expect(CODES.length).toBeGreaterThanOrEqual(51);
    for (const code of CODES) {
      const key = ERROR_CATALOG[code].messageKey;
      expect(key, `${code} messageKey`).toMatch(/^err\./);
      const text = t(key as LocaleKey);
      expect(text, `${code} -> ${key}`).not.toBe(key);
      expect(text.trim().length, `${code} copy`).toBeGreaterThan(0);
    }
  });

  it('keeps err.* copy free of internal jargon for the user-facing codes (UX-XC-30)', () => {
    const jargon = /SYNC_TOKEN|\bLWW\b|\bD1\b|WebSocket|goAway|\bTPM\b|SQLite|IndexedDB|\bWAV\b/;
    for (const code of CODES) {
      const text = t(ERROR_CATALOG[code].messageKey as LocaleKey);
      expect(text, code).not.toMatch(jargon);
      expect(text, code).not.toMatch(/LL-[A-Z]+-\d{3}/);
    }
  });

  it('resolves the message through err.* and keeps the catalog code out of it', () => {
    const err = createAppError('LL-NET-201');
    expect(resolveErrorMessage(err)).toBe(t('err.net.offline'));
  });

  it('honours an explicit userMessageVi override instead of err.*', () => {
    const err = createAppError('LL-DB-606', { userMessageVi: 'Thông điệp riêng của ngữ cảnh.' });
    expect(resolveErrorMessage(err)).toBe('Thông điệp riêng của ngữ cảnh.');
  });

  it('formatUiError puts the message first and the code after (UX-NAV-48)', () => {
    const text = formatUiError(createAppError('LL-AUTH-102'));
    expect(text.startsWith(t('err.auth.invalid_key'))).toBe(true);
    expect(text).toContain('LL-AUTH-102');
    expect(text.indexOf('LL-AUTH-102')).toBeGreaterThan(text.indexOf(t('err.auth.invalid_key')));
  });

  it('formatUiErrorParts exposes message and code separately', () => {
    expect(formatUiErrorParts(createAppError('LL-SYNC-801'))).toEqual({
      message: t('err.sync.unauthorized'),
      code: 'LL-SYNC-801',
    });
    expect(formatUiErrorParts(new Error('x'))).toEqual({ message: t('errors.generic') });
  });

  it('never leaks the raw message of a non-AppError (e.g. "Failed to fetch")', () => {
    expect(formatUiError(new TypeError('Failed to fetch'))).toBe(t('errors.generic'));
    expect(formatUiError('boom')).toBe(t('errors.generic'));
    expect(formatUiError(undefined, 'dự phòng')).toBe('dự phòng');
  });

  it('scrubs secrets that leak into an overridden AppError message', () => {
    const err = createAppError('LL-NET-204', {
      userMessageVi: 'Lỗi tại https://x.test/ws?key=AIzaSyA1234567890123456789012345 rồi',
    });
    const text = formatUiError(err);
    expect(text).not.toContain('AIzaSyA1234567890123456789012345');
    expect(text).toContain('[REDACTED]');
  });
});
