import { currencyCodes, shiftDate, type DailyRate } from './contracts';

export async function collectDailyWindow(
  scheduledDay: string,
  existing: DailyRate[],
  fetchDailyRates: (date: string) => Promise<DailyRate[]>,
  save: (rates: DailyRate[]) => Promise<number>,
  lookback = 7,
  start = 1,
) {
  const covered = new Map<string, Set<string>>();
  for (const record of existing) {
    if (record.source !== 'koreaexim') continue;
    const currencies = covered.get(record.rate_date) ?? new Set<string>();
    currencies.add(record.currency_code);
    covered.set(record.rate_date, currencies);
  }

  const rows: DailyRate[] = [];
  const missing: string[] = [];
  const failed: string[] = [];
  for (let offset = start; offset <= lookback; offset += 1) {
    const date = shiftDate(scheduledDay, -offset);
    const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
    if (weekday === 0 || weekday === 6 || covered.get(date)?.size === currencyCodes.length) continue;
    try {
      const rates = await fetchDailyRates(date);
      if (rates.some((row) => row.rate_date !== date || row.source !== 'koreaexim')) throw new Error('Invalid daily source date');
      if (!rates.length) missing.push(date);
      rows.push(...rates);
    } catch {
      failed.push(date);
    }
  }
  return { changed: await save(rows), missing, failed };
}
