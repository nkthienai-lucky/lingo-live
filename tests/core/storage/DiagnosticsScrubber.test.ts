import { describe, it, expect } from 'vitest';
import {
  scrubSecrets,
  scrubObject,
  RingLogger,
} from '../../../src/core/storage/DiagnosticsScrubber';

describe('DiagnosticsScrubber', () => {
  it('redacts ?key=, access_token=, Bearer tokens, AIza... and AQ.... keys', () => {
    const raw =
      'wss://host/ws?key=AIzaSyTEST12345678901234567890&foo=1 access_token=tok_abc Bearer abc.def.ghi AIzaSySECONDKEY12345678901234 AQ.TEST_MOCK_KEY_1234567890abcdef.xyz';
    const scrubbed = scrubSecrets(raw);
    expect(scrubbed).not.toContain('AIzaSy');
    expect(scrubbed).not.toContain('AQ.TEST_MOCK_KEY');
    expect(scrubbed).not.toContain('tok_abc');
    expect(scrubbed).not.toContain('abc.def.ghi');
    expect(scrubbed).toContain('[REDACTED]');
    expect(scrubbed).toContain('[REDACTED_API_KEY]');
  });

  it('scrubs Error non-enumerable name/message/stack without leaking keys', () => {
    const err = new Error('Request failed for AQ.TEST_MOCK_KEY_1234567890abcdefg');
    const scrubbed = scrubObject({ err }) as {
      err: { name: string; message: string; stack?: string };
    };
    expect(scrubbed.err.name).toBe('Error');
    expect(scrubbed.err.message).toContain('[REDACTED_API_KEY]');
    expect(scrubbed.err.message).not.toContain('AQ.TEST_MOCK_KEY');
    expect(scrubbed.err.stack).not.toContain('AQ.TEST_MOCK_KEY');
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

  it('redacts non-alphanumeric Bearer tokens (case-insensitive) and rawApiKey/x-goog-api-key/encryptedApiKeys/wrappingKey fields', () => {
    const scrubbed = scrubSecrets('Authorization: bearer tok!@#$%:^&*123');
    expect(scrubbed).toBe('Authorization: bearer [REDACTED_TOKEN]');

    const obj = scrubObject({
      rawApiKey: 'AIzaSyTEST_MOCK_KEY_RAW_1234567890',
      'x-goog-api-key': 'AIzaSyTEST_MOCK_KEY_HEADER_123456',
      encryptedApiKeys: { ciphertextBase64: 'abc' },
      wrappingKey: { extractable: false },
    });
    expect(obj.rawApiKey).toBe('[REDACTED]');
    expect(obj['x-goog-api-key']).toBe('[REDACTED]');
    expect(obj.encryptedApiKeys).toBe('[REDACTED]');
    expect(obj.wrappingKey).toBe('[REDACTED]');

    const logger = new RingLogger(10);
    logger.push('ERROR', { detail: 'bearer secret$tok!@#' });
    const exported = JSON.parse(
      logger.exportDiagnosticBundle({
        appVersion: '0.1.0',
        platform: 'web',
        userAgent: 'vitest',
        sampleRate: 16000,
        isSecureContext: true,
      }),
    ) as { events: Array<{ detail?: string }> };
    expect(exported.events[0].detail).toBe('bearer [REDACTED_TOKEN]');
  });
});
