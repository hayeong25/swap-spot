import { expect, it, vi } from 'vitest';
import { collectDailyWindow } from '../src/lib/rates/collect';
import type { DailyRate } from '../src/lib/rates/contracts';

function point(date: string, currency: DailyRate['currency_code'] = 'USD'): DailyRate {
  return { currency_code: currency, rate: 1400, rate_date: date, spread: null, tt_buy_rate: null, tt_sell_rate: null, source: 'koreaexim' };
}

it('looks back from the scheduled day, skips weekends, and keeps partial history on failure', async () => {
  const fetchRates = vi.fn(async (day: string) => {
    if (day === '2026-12-17') throw new Error('upstream failure');
    return [point(day, 'EUR')];
  });
  const save = vi.fn(async (rates: DailyRate[]) => rates.length);
  const report = await collectDailyWindow('2026-12-21', [point('2026-12-18')], fetchRates, save, 4);
  expect(fetchRates.mock.calls.map(([day]) => day)).toEqual(['2026-12-18', '2026-12-17']);
  expect(save).toHaveBeenCalledWith([point('2026-12-18', 'EUR')]);
  expect(report).toEqual({ changed: 1, missing: [], failed: ['2026-12-17'] });
});

it('allows a disjoint backfill chunk without fetching an earlier chunk again', async () => {
  const fetchRates = vi.fn(async () => []);
  await collectDailyWindow('2026-12-22', [], fetchRates, async () => 0, 5, 4);
  expect(fetchRates.mock.calls).toHaveLength(2);
});
