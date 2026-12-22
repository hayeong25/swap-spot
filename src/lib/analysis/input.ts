import { getHistory, selectDailyRates } from '../storage/history';
import { businessDate } from '../rates/contracts';
import { getLatestQuotes } from '../rates/latest';
import { computeTiming } from './timing';

export async function getAnalysisInput(currency: string, now: Date) {
  const [history, latest] = await Promise.all([getHistory(), getLatestQuotes(now)]);
  const series = selectDailyRates(history, currency, businessDate(now), 90);
  const current = latest.find((quote) => quote.currency_code === currency);
  return { rates: series.map(({ rate }) => rate), latest: current?.rate };
}

export async function getLatestQuotesWithTiming(now = new Date()) {
  const [quotes, history] = await Promise.all([
    getLatestQuotes(now),
    getHistory().catch(() => []),
  ]);
  const today = businessDate(now);
  // The longest signal needs 20 daily observations.
  const minimumTimingPoints = 20;
  return quotes.map((quote) => {
    const rates = selectDailyRates(history, quote.currency_code, today, 90)
      .filter(({ source }) => source === 'koreaexim')
      .map(({ rate }) => rate);
    const timing_recommendation = quote.source !== 'demo' && rates.length >= minimumTimingPoints
      ? computeTiming(quote.currency_code, rates, quote.rate, now).recommendation
      : null;
    return { ...quote, timing_recommendation };
  });
}
