import { formatWon, kstTimestamp, round, sampleDeviation } from './math';

const simulations = 5000;
const blockLength = 3;
const horizons = [
  { weeks: 1, business_days: 5 },
  { weeks: 2, business_days: 10 },
  { weeks: 3, business_days: 15 },
] as const;

function logReturns(rates: readonly number[]): number[] {
  const returns: number[] = [];
  for (let index = 1; index < rates.length; index += 1) {
    if (rates[index - 1] > 0 && rates[index] > 0) {
      returns.push(Math.log(rates[index] / rates[index - 1]));
    }
  }
  return returns;
}

function generateTargets(current: number, rates: readonly number[], horizonDeviation: number): number[] {
  const targets = [0.15, 0.3, 0.55, 1].map(multiplier =>
    round(current * Math.exp(-multiplier * horizonDeviation), 2),
  );
  const sortedRates = [...rates].sort((left, right) => left - right);
  const firstQuartile = sortedRates[Math.floor(sortedRates.length / 4)];
  if (firstQuartile < targets[0]) targets.push(round(firstQuartile, 2));
  return [...new Set(targets)].sort((left, right) => right - left).slice(0, 4);
}

export function computeForecast(
  currency: string, dailyRates: readonly number[], latest: number | undefined, now: Date,
  random: () => number = Math.random,
) {
  const lastDaily = dailyRates[dailyRates.length - 1];
  const current = latest ?? lastDaily ?? 0;
  const shared = { currency_code: currency, current_rate: current, updated_at: kstTimestamp(now) };

  const insufficient = {
    ...shared,
    data_points: dailyRates.length,
    horizons: [],
    error: '데이터가 부족하여 예측할 수 없습니다.',
  };
  if (dailyRates.length < 15 || current <= 0) return insufficient;

  const rates = latest !== undefined && Math.abs(lastDaily - latest) > 0.01
    ? [...dailyRates, latest]
    : dailyRates;
  const returns = logReturns(rates);
  const growth = returns.map(value => Math.exp(value));
  if (growth.length === 0) return insufficient;

  const dailyDeviation = sampleDeviation(returns);
  const length = Math.min(blockLength, growth.length);
  const choices = growth.length - length + 1;

  const estimates = horizons.map(horizon => {
    const targets = generateTargets(current, rates, dailyDeviation * Math.sqrt(horizon.business_days));
    const hits = targets.map(() => 0);
    const terminalRates: number[] = [];

    for (let simulation = 0; simulation < simulations; simulation += 1) {
      let price = current;
      let pathMinimum = Infinity;
      for (let day = 0; day < horizon.business_days; day += length) {
        const start = Math.floor(random() * choices);
        const remaining = Math.min(length, horizon.business_days - day);
        for (let offset = 0; offset < remaining; offset += 1) {
          price *= growth[start + offset];
          pathMinimum = Math.min(pathMinimum, price);
        }
      }
      for (let index = 0; index < targets.length; index += 1) {
        if (pathMinimum <= targets[index]) hits[index] += 1;
      }
      terminalRates.push(price);
    }

    terminalRates.sort((left, right) => left - right);
    const percentile = (value: number) => round(terminalRates[Math.floor(simulations * value)], 2);
    return {
      ...horizon,
      targets: targets.map((rate, index) => ({
        rate, label: formatWon(rate), probability: round(hits[index] / simulations, 3),
      })),
      distribution: {
        p5: percentile(0.05), p25: percentile(0.25), p50: percentile(0.5),
        p75: percentile(0.75), p95: percentile(0.95),
      },
    };
  });

  return {
    ...shared,
    data_points: rates.length,
    daily_volatility_pct: round(dailyDeviation * 100, 3),
    annual_volatility_pct: round(dailyDeviation * Math.sqrt(252) * 100, 1),
    num_simulations: simulations,
    horizons: estimates,
  };
}
