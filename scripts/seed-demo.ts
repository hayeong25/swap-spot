import { businessDate, currencyCodes, shiftDate, type DailyRate } from '../src/lib/rates/contracts';
import { persistHistory } from '../src/lib/storage/history';

if (process.env.VERCEL || process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) {
  throw new Error('Demo seeding only runs against local storage');
}
const base = [1400, 1520, 940, 1750, 195, 1560, 1010, 925, 180, 1040, 42];
const today = businessDate(new Date());
const rows: DailyRate[] = [];
for (let days = 90; days > 0; days -= 1) {
  const date = shiftDate(today, -days);
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
  if (weekday === 0 || weekday === 6) continue;
  for (const [index, currency_code] of currencyCodes.entries()) {
    const rate = Math.round(base[index] * (1 + Math.sin(days / 7 + index) * 0.02 + (90 - days) / 6000) * 100) / 100;
    rows.push({
      currency_code, rate_date: date, rate, source: 'demo',
      tt_buy_rate: null, tt_sell_rate: null, spread: null,
    });
  }
}
console.log(JSON.stringify({ demo: true, insertedOrUpdated: await persistHistory(rows) }));
