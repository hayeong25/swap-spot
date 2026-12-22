import { describe, expect, it } from 'vitest';
import { meetsCondition, mayTrigger } from '../src/lib/rates/alert-rules';

describe('browser alert conditions', () => {
  it('uses inclusive thresholds and absolute prior-day movement', () => {
    expect(meetsCondition('below', 100, 100)).toBe(true);
    expect(meetsCondition('above', 100, 100)).toBe(true);
    expect(meetsCondition('percent_change', 5, 95, 100)).toBe(true);
    expect(meetsCondition('percent_change', 5, 105, 0)).toBe(false);
  });

  it('reopens the alert at exactly 60 minutes and rejects inactive alerts', () => {
    const original = '2026-12-22T02:00:00Z';
    expect(mayTrigger({ is_active: true, last_triggered_at: original }, new Date('2026-12-22T02:59:59Z'))).toBe(false);
    expect(mayTrigger({ is_active: true, last_triggered_at: original }, new Date('2026-12-22T03:00:00Z'))).toBe(true);
    expect(mayTrigger({ is_active: false, last_triggered_at: null }, new Date())).toBe(false);
  });
});
