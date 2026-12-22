import { getDailySummary, latestBefore } from '../storage/history';
import { readCache, shareInFlight, writeCache } from '../storage/cache';
import { businessDate, currencies, currencyCodes, isCurrencyCode, shiftDate, type LatestQuote } from './contracts';
import { fetchHanaQuotes } from './sources/hanabank';
import type { UpstreamRate } from './sources/types';

const key = 'hana-latest';
const freshFor = 110_000;
const quoteFreshFor = 15 * 60_000;
type HanaSnapshot = { rows: UpstreamRate[]; checkedAt: number; providerFailed: boolean };

async function hanaSnapshot(): Promise<HanaSnapshot> {
  const current = await readCache<HanaSnapshot>(key);
  if (current && Date.now() - current.checkedAt < freshFor) return current;

  return shareInFlight(key, async () => {
    let snapshot: HanaSnapshot;
    try {
      const rows = await fetchHanaQuotes();
      if (!rows.some(({ currency_code }) => isCurrencyCode(currency_code))) throw new Error('No supported Hana rates');
      snapshot = { rows, checkedAt: Date.now(), providerFailed: false };
      await writeCache('hana-last-good', snapshot, 24 * 60 * 60);
    } catch {
      console.warn('Hana rate collection did not return usable data');
      const previous = await readCache<HanaSnapshot>('hana-last-good');
      snapshot = { rows: previous?.rows ?? [], checkedAt: Date.now(), providerFailed: true };
    }
    await writeCache(key, snapshot, 110);
    return snapshot;
  });
}

export async function getLatestQuotes(now = new Date()): Promise<LatestQuote[]> {
  const [snapshot, history] = await Promise.all([hanaSnapshot(), getDailySummary().catch(() => {
    console.warn('Daily fallback could not be read');
    return [];
  })]);
  const indexed = new Map(snapshot.rows.map((row) => [row.currency_code, row]));
  const result: LatestQuote[] = [];

  for (const currency_code of currencyCodes) {
    const currency_name = currencies[currency_code].name;
    const row = indexed.get(currency_code);
    if (row) {
      const age = row.quote_at === null ? null : now.getTime() - Date.parse(row.quote_at);
      const previous = latestBefore(history, currency_code, row.rate_date);
      let quality: LatestQuote['quality'] = 'unverified';
      if (snapshot.providerFailed) quality = 'delayed';
      else if (age !== null && Number.isFinite(age) && age >= -60_000) quality = age <= quoteFreshFor ? 'live' : 'delayed';
      result.push({
        currency_code, currency_name, base_currency: 'KRW', rate: row.rate,
        tt_buy_rate: row.tt_buy_rate, tt_sell_rate: row.tt_sell_rate, cash_buy_rate: row.cash_buy_rate,
        cash_sell_rate: row.cash_sell_rate, spread: row.spread, source: 'hanabank',
        updated_at: row.fetched_at, rate_date: row.rate_date, quote_at: row.quote_at, quality,
        previous_daily_rate: quality === 'live' && previous?.source === 'koreaexim' ? previous.rate : undefined,
      });
    } else {
      const daily = latestBefore(history, currency_code, shiftDate(businessDate(now), 1));
      if (daily) {
        result.push({
          ...daily, currency_name, base_currency: 'KRW', cash_buy_rate: null, cash_sell_rate: null,
          updated_at: null, quote_at: null, quality: 'daily',
        });
      }
    }
  }
  return result;
}
