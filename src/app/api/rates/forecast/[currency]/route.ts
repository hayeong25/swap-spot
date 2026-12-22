import { computeForecast } from '@/lib/rates/forecast';
import { parseCurrency, respond } from '@/lib/http';
import { getAnalysisInput } from '@/lib/rates/analysis-input';
import { isCurrencyCode } from '@/lib/rates/contracts';
import { readCache, shareInFlight, writeCache } from '@/lib/storage/cache';

export async function GET(_request: Request, context: { params: Promise<{ currency: string }> }) {
  return respond(async () => {
    const code = parseCurrency((await context.params).currency);
    const now = new Date();
    if (!isCurrencyCode(code)) return computeForecast(code, [], undefined, now);
    const key = 'forecast:' + code;
    const cached = await readCache<ReturnType<typeof computeForecast>>(key);
    if (cached) return cached;
    return shareInFlight(key, async () => {
      const input = await getAnalysisInput(code, now);
      const result = computeForecast(code, input.rates, input.latest, now);
      if (!('error' in result)) await writeCache(key, result, 300);
      return result;
    });
  });
}
