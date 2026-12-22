import { z } from 'zod';
import { currencyCodes, dailyRateSchema, shiftDate, type DailyRate } from '../rates/contracts';
import { jsonStore, updateJson } from './blob';
import { clearCache, readCache, shareInFlight, writeCache } from './cache';

const historyKey = 'history/v1.json';
const cacheKey = 'history:' + (process.env.RATE_DATA_DIR ?? 'default');
const summaryKey = cacheKey + ':daily-summary';
const historySchema = z.object({ version: z.literal(1), rates: z.array(dailyRateSchema) });
const isHosted = () => Boolean(process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

function decodeHistory(value: unknown): z.infer<typeof historySchema> {
  const history = historySchema.parse(value ?? { version: 1, rates: [] });
  if (isHosted() && history.rates.some((row) => row.source !== 'koreaexim')) {
    throw new Error('Only KoreaExim history can be stored in the deployed app');
  }
  return history;
}

export function mergeDailyRates(current: DailyRate[], newRates: DailyRate[]): DailyRate[] {
  const byDateAndCurrency = new Map<string, DailyRate>();
  for (const rate of [...current, ...newRates]) {
    const key = rate.rate_date + ':' + rate.currency_code;
    if (rate.source === 'demo' && byDateAndCurrency.get(key)?.source === 'koreaexim') continue;
    byDateAndCurrency.set(key, rate);
  }
  return [...byDateAndCurrency.values()].sort((left, right) =>
    left.rate_date.localeCompare(right.rate_date) || left.currency_code.localeCompare(right.currency_code));
}

export async function getHistory(): Promise<DailyRate[]> {
  const cached = await readCache<DailyRate[]>(cacheKey);
  if (cached) return cached;
  return shareInFlight(cacheKey, async () => {
    const rates = decodeHistory((await jsonStore().read(historyKey))?.value).rates;
    await writeCache(cacheKey, rates, 900);
    return rates;
  });
}

export function summarizeHistory(history: DailyRate[]) {
  return currencyCodes.flatMap((currency) => history.filter((row) => row.currency_code === currency).slice(-2));
}

export async function getDailySummary(): Promise<DailyRate[]> {
  const cached = await readCache<DailyRate[]>(summaryKey);
  if (cached) return cached;
  return shareInFlight(summaryKey, async () => {
    const rates = summarizeHistory(await getHistory());
    await writeCache(summaryKey, rates, 900);
    return rates;
  });
}

export async function persistHistory(newRates: DailyRate[]): Promise<number> {
  if (!newRates.length) return 0;
  const changes = await updateJson(jsonStore(), historyKey, decodeHistory, (current) => {
    const next = decodeHistory({ version: 1, rates: mergeDailyRates(current.rates, newRates) });
    const byKey = new Map(current.rates.map((rate) => [rate.rate_date + ':' + rate.currency_code, JSON.stringify(rate)]));
    const changed = next.rates.filter((rate) => byKey.get(rate.rate_date + ':' + rate.currency_code) !== JSON.stringify(rate)).length;
    return { next: changed ? next : undefined, result: changed };
  });
  if (changes) await Promise.all([clearCache(cacheKey), clearCache(summaryKey)]);
  return changes;
}

export function selectDailyRates(history: DailyRate[], currency: string, today: string, days: number) {
  const start = shiftDate(today, -days);
  return history
    .filter((rate) => rate.currency_code === currency && rate.rate_date >= start && rate.rate_date <= today)
    .map(({ rate_date, rate, tt_buy_rate, tt_sell_rate, spread, source }) =>
      ({ date: rate_date, rate, tt_buy_rate, tt_sell_rate, spread, source }));
}

export function latestBefore(history: DailyRate[], currency: string, date: string): DailyRate | undefined {
  return history.findLast((rate) => rate.currency_code === currency && rate.rate_date < date);
}

export function getHistoryCoverage(history: DailyRate[], today: string, days: number) {
  const lastAcceptable = shiftDate(today, -7);
  const firstAcceptable = shiftDate(today, -Math.max(1, days - 10));
  return currencyCodes.map((currency) => {
    const rows = selectDailyRates(history, currency, today, days).filter((row) => row.source === 'koreaexim');
    const first = rows[0]?.date ?? null;
    const last = rows.at(-1)?.date ?? null;
    const ready = Boolean(first && last && first <= firstAcceptable && last >= lastAcceptable && rows.length >= Math.floor(days * 0.5));
    return { currency, points: rows.length, first, last, ready };
  });
}
