import { describe, it, expect } from 'vitest';
import {
  scrubSecrets,
  scrubObject,
  RingLogger,
} from '../../../src/core/storage/DiagnosticsScrubber';

describe('DiagnosticsScrubber', () => {
  it('redacts ?key=, access_token=, Bearer tokens, and AIza keys', () => {
    const raw =
      'wss://host/ws?key=AIzaSyTEST12345678901234567890&foo=1 access_token=tok_abc Bearer abc.def.ghi AIzaSySECONDKEY12345678901234';
    const scrubbed = scrubSecrets(raw);
    expect(scrubbed).not.toContain('AIzaSy');
    expect(scrubbed).not.toContain('tok_abc');
    expect(scrubbed).not.toContain('abc.def.ghi');
    expect(scrubbed).toContain('[REDACTED]');
  });

  it('strips sensitive fields and nested secrets inside scrubObject and RingLogger', () => {
    const dirty = {
      url: 'https://generativelanguage.googleapis.com/v1beta?key=AIzaSySECRETKEY123456789012',
      apiKey: 'secret',
      SYNC_TOKEN: 'sync_secret',
      transcript: 'private speech',
      nested: { auth: 'Bearer my-jwt-token-xyz' },
    };
    const cleaned = scrubObject(dirty);
    expect(cleaned.apiKey).toBe('[REDACTED]');
    expect(cleaned.SYNC_TOKEN).toBe('[REDACTED]');
    expect(cleaned.transcript).toBe('[REDACTED]');
    expect(cleaned.nested.auth).toBe('Bearer [REDACTED_TOKEN]');
    expect(cleaned.url).not.toContain('AIzaSy');

    const logger = new RingLogger(50);
    for (let i = 0; i < 60; i++) {
      logger.push('INFO', { detail: `ev-${i} key=AIzaSyLEAKED123456789012345678` });
    }
    const bundle = logger.exportDiagnosticBundle({
      appVersion: '0.1.0',
      platform: 'Web',
      userAgent: 'Vitest',
      sampleRate: 48000,
      isSecureContext: true,
    });
    const parsed = JSON.parse(bundle);
    expect(parsed.events).toHaveLength(50);
    expect(parsed.events[0].detail).toContain('ev-10');
    expect(parsed.events[49].detail).toContain('ev-59');
    expect(bundle).not.toContain('AIzaSyLEAKED');
  });

  it('redacts sensitive keys in arrays and nested structures while preserving primitives', () => {
    const dirty = {
      passphrase: 'my-secret-passphrase',
      syncToken: 'tok-xyz',
      audioBlobs: ['blob1', 'blob2'],
      authorization: 'Bearer secret-token',
      responseBody: '{"echo":"secret"}',
      safeCount: 42,
      safeFlag: true,
      items: [
        { apiKey: 'AIzaSy1234567890123456789012345', label: 'ok' },
        'https://example.com/ws?access_token=abc12345',
      ],
    };

    const cleaned = scrubObject(dirty);
    expect(cleaned.passphrase).toBe('[REDACTED]');
    expect(cleaned.syncToken).toBe('[REDACTED]');
    expect(cleaned.audioBlobs).toBe('[REDACTED]');
    expect(cleaned.authorization).toBe('[REDACTED]');
    expect(cleaned.responseBody).toBe('[REDACTED]');
    expect(cleaned.safeCount).toBe(42);
    expect(cleaned.safeFlag).toBe(true);
    expect((cleaned.items[0] as { apiKey: string; label: string }).apiKey).toBe('[REDACTED]');
    expect((cleaned.items[0] as { apiKey: string; label: string }).label).toBe('ok');
    expect(cleaned.items[1]).not.toContain('abc12345');
  });

  it('omits DEBUG events when configured for production', () => {
    const prodLogger = new RingLogger(50, { isProduction: true });
    prodLogger.push('DEBUG' as unknown as 'INFO', { detail: 'debug-only' });
    prodLogger.push('WARN', { detail: 'warn-kept' });
    expect(prodLogger.getEvents()).toHaveLength(1);
    expect(prodLogger.getEvents()[0].detail).toBe('warn-kept');
  });
});
