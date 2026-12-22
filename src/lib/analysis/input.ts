import { getHistory, selectDailyRates } from '../storage/history';
import { businessDate } from '../rates/contracts';
import { getLatestQuotes } from '../rates/latest';

export async function getAnalysisInput(currency: string, now: Date) {
  const [history, latest] = await Promise.all([getHistory(), getLatestQuotes(now)]);
  const series = selectDailyRates(history, currency, businessDate(now), 90);
  const current = latest.find((quote) => quote.currency_code === currency);
  return { rates: series.map(({ rate }) => rate), latest: current?.rate };
}
