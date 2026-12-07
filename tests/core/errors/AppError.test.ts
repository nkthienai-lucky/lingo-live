import { describe, it, expect } from 'vitest';
import { createAppError, LingoAppError, ERROR_CATALOG } from '../../../src/core/errors/AppError';

describe('AppError', () => {
  it('registers all 51 canonical LL-* error codes from SPEC-ERR-01', () => {
    expect(Object.keys(ERROR_CATALOG)).toHaveLength(51);
    expect(ERROR_CATALOG['LL-SYNC-805'].severity).toBe('RECOVERABLE');
    expect(ERROR_CATALOG['LL-AUD-308'].retryable).toBe(false);
    expect(ERROR_CATALOG['LL-SYNC-801'].recoveryAction).toBe('CONFIGURE_SYNC');
    expect(ERROR_CATALOG['LL-CNT-707']).toMatchObject({
      severity: 'RECOVERABLE',
      retryable: false,
      messageKey: 'err.cnt.ai_generation_schema_mismatch',
    });
  });

  it('creates LingoAppError with defaults and safe overrides', () => {
    const err = createAppError('LL-NET-205', { httpStatus: 429 });
    expect(err).toBeInstanceOf(LingoAppError);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('LingoAppError');
    expect(err.code).toBe('LL-NET-205');
    expect(err.httpStatus).toBe(429);
    expect(err.retryable).toBe(true);
    expect(err.userMessageVi.length).toBeGreaterThan(0);
    expect(err.message).toBe(err.userMessageVi);
  });

  it('populates non-empty Vietnamese defaults and valid metadata for every catalog entry', () => {
    const entries = Object.entries(ERROR_CATALOG);
    expect(entries).toHaveLength(51);

    for (const [code, spec] of entries) {
      expect(code).toMatch(/^LL-(AUTH|NET|AUD|LIVE|EVAL|DB|CNT|SYNC)-\d{3}$/);
      expect(spec.userMessageVi.trim().length).toBeGreaterThan(0);
      expect(['FATAL', 'RECOVERABLE', 'DEGRADED', 'INFO']).toContain(spec.severity);
      expect(typeof spec.retryable).toBe('boolean');
      expect([
        'SWITCH_KEY',
        'SELECT_MODEL',
        'RETRY',
        'CONFIGURE_SYNC',
        'OPEN_HTTPS',
        'REQUEST_MIC',
        'RELOAD_PWA',
        'EXPORT_BACKUP',
        'NONE',
      ]).toContain(spec.recoveryAction);
    }
  });

  it('supports wsCloseCode, messageKey, and safeContext overrides', () => {
    const err = createAppError('LL-AUTH-102', {
      wsCloseCode: 1008,
      messageKey: 'err.auth.invalid_key',
      safeContext: { endpoint: 'BidiGenerateContent', attempt: 1, hasHandle: false },
    });
    expect(err.wsCloseCode).toBe(1008);
    expect(err.messageKey).toBe('err.auth.invalid_key');
    expect(err.safeContext).toEqual({
      endpoint: 'BidiGenerateContent',
      attempt: 1,
      hasHandle: false,
    });
  });
});
