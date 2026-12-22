import { describe, expect, it } from 'vitest';
import { HttpError, parseCurrency, parseDays, parseTravelDate } from '../src/lib/http';

describe('legacy rate API inputs', () => {
  it('normalizes a currency and preserves error status', () => {
    expect(parseCurrency(' usd ')).toBe('USD');
    expect(() => parseCurrency('USD1')).toThrow(HttpError);
  });

  it('preserves the 1–365 history contract and calendar date validation', () => {
    expect(parseDays(null)).toBe(30);
    expect(parseDays('365')).toBe(365);
    expect(() => parseDays('366')).toThrow(HttpError);
    expect(parseTravelDate('2028-02-29')).toBe('2028-02-29');
    expect(() => parseTravelDate('2026-02-29')).toThrow(HttpError);
  });
});
