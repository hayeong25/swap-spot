import { respond } from '@/lib/http';
import { businessDate, shiftDate } from '@/lib/rates/contracts';
import { checkEcos } from '@/lib/rates/sources/ecos';
import { fetchHanaQuotes } from '@/lib/rates/sources/hanabank';
import { fetchDaily } from '@/lib/rates/sources/koreaexim';
import { readCache, shareInFlight, writeCache } from '@/lib/storage/cache';

export const dynamic = 'force-dynamic';
export async function GET() {
  return respond(async () => {
    const key = 'sources-health';
    const cached = await readCache<Record<string, boolean>>(key);
    if (cached) return cached;
    return shareInFlight(key, async () => {
      const date = shiftDate(businessDate(new Date()), -1);
      const results = await Promise.allSettled([fetchDaily(date), fetchHanaQuotes(), checkEcos()]);
      const [koreaexim, hanabank, ecos] = results;
      const result = {
        koreaexim: koreaexim.status === 'fulfilled',
        hanabank: hanabank.status === 'fulfilled' && hanabank.value.length > 0,
        ecos: ecos.status === 'fulfilled' && ecos.value,
      };
      await writeCache(key, result, 110);
      return result;
    });
  });
}
