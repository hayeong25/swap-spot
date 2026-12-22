import { dailyRateSchema, isCurrencyCode } from './contracts';
import { fetchDaily } from './sources/koreaexim';

export async function fetchCanonicalRates(date: string) {
  const upstream = await fetchDaily(date);
  return upstream.filter((row) => isCurrencyCode(row.currency_code)).map((row) => {
    if (row.rate_date !== date) throw new Error('KoreaExim returned an unexpected rate date');
    return dailyRateSchema.parse({ ...row, source: 'koreaexim' });
  });
}
