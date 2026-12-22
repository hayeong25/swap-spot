import { kstTimestamp, mean, round, sampleDeviation } from './math';

export type Recommendation = 'BUY' | 'HOLD' | 'WAIT';

function movingAverageSignal(rates: readonly number[]): Recommendation {
  if (rates.length < 20) return 'HOLD';
  const short = mean(rates.slice(-5));
  const long = mean(rates.slice(-20));
  if (short < long * 0.998) return 'WAIT';
  if (short > long * 1.002) return 'BUY';
  return 'HOLD';
}

function percentileRank(current: number, rates: readonly number[]): number {
  return rates.filter(rate => rate < current).length / rates.length;
}

function percentileSignal(rank: number, count: number): Recommendation {
  if (count < 10) return 'HOLD';
  if (rank <= 0.25) return 'BUY';
  if (rank >= 0.75) return 'WAIT';
  return 'HOLD';
}

function bollingerSignal(rates: readonly number[]): Recommendation {
  if (rates.length < 20) return 'HOLD';
  const window = rates.slice(-20);
  const average = mean(window);
  const deviation = sampleDeviation(window);
  if (deviation === 0) return 'HOLD';
  const current = window[window.length - 1];
  if (current <= average - 2 * deviation) return 'BUY';
  if (current >= average + 2 * deviation) return 'WAIT';
  return 'HOLD';
}

function averageOrLast(rates: readonly number[], size: number): number {
  return rates.length >= size ? mean(rates.slice(-size)) : rates[rates.length - 1];
}

export function computeTiming(
  currency: string, dailyRates: readonly number[], latest: number | undefined, now: Date,
) {
  const lastDaily = dailyRates[dailyRates.length - 1];
  const current = latest ?? lastDaily ?? 0;
  const shared = {
    currency_code: currency,
    current_rate: current,
    updated_at: kstTimestamp(now),
  };

  if (dailyRates.length === 0 || current <= 0) {
    return {
      ...shared,
      recommendation: 'HOLD' as const,
      confidence: 0,
      signals: {},
      percentile_90d: 50,
      ma_short: 0,
      ma_long: 0,
    };
  }

  const rates = latest !== undefined && lastDaily !== latest ? [...dailyRates, latest] : dailyRates;
  const rank = percentileRank(current, rates);
  const signals = {
    moving_average: movingAverageSignal(rates),
    percentile: percentileSignal(rank, rates.length),
    bollinger: bollingerSignal(rates),
  };
  const votes = Object.values(signals);
  const buys = votes.filter(vote => vote === 'BUY').length;
  const waits = votes.filter(vote => vote === 'WAIT').length;
  const recommendation: Recommendation = buys >= 2 ? 'BUY' : waits >= 2 ? 'WAIT' : 'HOLD';
  const count = Math.max(buys, waits);

  return {
    ...shared,
    recommendation,
    confidence: count >= 2 ? round(count / 3, 2) : 0.5,
    signals,
    percentile_90d: round(rank * 100, 1),
    ma_short: round(averageOrLast(rates, 5), 2),
    ma_long: round(averageOrLast(rates, 20), 2),
  };
}
