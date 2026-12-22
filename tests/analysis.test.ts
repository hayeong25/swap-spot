import { expect, test } from 'vitest';
import { round } from '../src/lib/analysis/math';
import { computeTiming } from '../src/lib/analysis/timing';
import { computeTravelTiming } from '../src/lib/analysis/travel';
import { computeForecast } from '../src/lib/analysis/forecast';

const now = new Date('2026-12-21T15:05:00Z');
const flatRates = () => Array<number>(20).fill(100);

test('timing preserves legacy votes, ties and sample standard deviation', () => {
  expect(computeTiming('USD', flatRates(), 100, now)).toMatchObject({
    recommendation: 'HOLD', confidence: 0.5, percentile_90d: 0, ma_short: 100, ma_long: 100,
    signals: { moving_average: 'HOLD', percentile: 'BUY', bollinger: 'HOLD' },
    updated_at: '2026-12-22T00:05:00.000+09:00',
  });
  expect(computeTiming('USD', [...Array<number>(19).fill(100), 80], undefined, now))
    .toMatchObject({ recommendation: 'BUY', confidence: 0.67, ma_short: 96, ma_long: 99,
      signals: { moving_average: 'WAIT', percentile: 'BUY', bollinger: 'BUY' } });
  expect(computeTiming('USD', [], 1300, now)).toMatchObject({ confidence: 0, signals: {}, current_rate: 1300 });
});

test('a latest observation is used by timing without mutating daily inputs', () => {
  const rates = flatRates();
  expect(computeTiming('USD', rates, 100.01, now)).toMatchObject({ current_rate: 100.01, percentile_90d: 95.2 });
  expect(rates).toEqual(flatRates());
});

test('travel uses Seoul travel days and preserves exact messages and threshold boundaries', () => {
  const rates = flatRates();
  expect(computeTravelTiming('USD', '2026-12-22', rates, 100, now)).toMatchObject({
    days_remaining: 0, urgency: 'immediate', recommendation: 'BUY', current_rate: 100,
    message: '출발일이 지났거나 당일입니다. 즉시 환전하세요.',
  });
  expect(computeTravelTiming('USD', '2026-12-29', rates, 100, now)).toMatchObject({
    days_remaining: 7, urgency: 'urgent', recommendation: 'BUY', target_rate: null,
    tip: '분할 환전 추천: 지금 70%, 출발 직전 나머지 30%',
  });
  expect(computeTravelTiming('USD', '2027-01-05', rates, 100, now)).toMatchObject({
    days_remaining: 14, urgency: 'caution', recommendation: 'HOLD', target_rate: 100,
  });
  expect(computeTravelTiming('USD', '2027-01-21', rates, 100, now)).toMatchObject({
    days_remaining: 30, urgency: 'relaxed',
  });
});

test('forecast keeps the 15-data-point gate and 0.01 live append threshold', () => {
  expect(computeForecast('USD', Array<number>(14).fill(100), 200, now)).toMatchObject({
    data_points: 14, horizons: [], error: '데이터가 부족하여 예측할 수 없습니다.',
  });
  const rates = flatRates();
  expect(computeForecast('USD', rates, 100.005, now, () => 0).data_points).toBe(20);
  expect(computeForecast('USD', rates, 100.02, now, () => 0).data_points).toBe(21);
  expect(rates).toEqual(flatRates());
});

test('forecast uses three block-based horizons, tests targets along the path, and returns terminal distribution', () => {
  const rates = [100, 90, 100, 110, ...Array<number>(16).fill(100)];
  const forecast = computeForecast('USD', rates, undefined, now, () => 0);
  if ('error' in forecast) throw new Error(forecast.error);
  expect(forecast.num_simulations).toBe(5000);
  expect(forecast.horizons.map(entry => [entry.weeks, entry.business_days])).toEqual([[1, 5], [2, 10], [3, 15]]);
  expect(forecast.horizons[0].distribution).toEqual({ p5: 110, p25: 110, p50: 110, p75: 110, p95: 110 });
  expect(forecast.horizons[0].targets[0].probability).toBe(1);
  expect(forecast.annual_volatility_pct).toBe(75.2);
});

test('decimal rounding distinguishes real midpoints from binary approximations', () => {
  expect(round(2.625, 2)).toBe(2.62);
  expect(round(2.675, 2)).toBe(2.67);
  expect(round(2.375, 2)).toBe(2.38);
});
