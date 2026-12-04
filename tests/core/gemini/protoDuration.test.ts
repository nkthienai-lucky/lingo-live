import { describe, it, expect } from 'vitest';
import { parseProtoDurationMs } from '../../../src/core/gemini/protoDuration';

describe('parseProtoDurationMs', () => {
  it('parses integer, decimal, and sub-second protobuf duration strings into milliseconds', () => {
    expect(parseProtoDurationMs('60s')).toBe(60_000);
    expect(parseProtoDurationMs('45.5s')).toBe(45_500);
    expect(parseProtoDurationMs('12.5s')).toBe(12_500);
    expect(parseProtoDurationMs('0.250s')).toBe(250);
    expect(parseProtoDurationMs('0.125s')).toBe(125);
    expect(parseProtoDurationMs('0s')).toBe(0);
    expect(parseProtoDurationMs('  1.5s  ')).toBe(1500);
  });

  it('returns 0 for undefined, empty, negative, or malformed duration strings', () => {
    expect(parseProtoDurationMs(undefined)).toBe(0);
    expect(parseProtoDurationMs('')).toBe(0);
    expect(parseProtoDurationMs('   ')).toBe(0);
    expect(parseProtoDurationMs('60')).toBe(0);
    expect(parseProtoDurationMs('60ms')).toBe(0);
    expect(parseProtoDurationMs('-5s')).toBe(0);
    expect(parseProtoDurationMs('NaNs')).toBe(0);
    expect(parseProtoDurationMs('Infinitys')).toBe(0);
    expect(parseProtoDurationMs('abc')).toBe(0);
  });
});
