import { parseCurrency, parseDays, respond } from '@/lib/http';
import { businessDate } from '@/lib/rates/contracts';
import { getHistory, selectDailyRates } from '@/lib/storage/history';

export async function GET(request: Request, context: { params: Promise<{ currency: string }> }) {
  return respond(async () => {
    const code = parseCurrency((await context.params).currency);
    const days = parseDays(new URL(request.url).searchParams.get('days'));
    return {
      currency_code: code, period_days: days,
      rates: selectDailyRates(await getHistory(), code, businessDate(new Date()), days),
    };
  });
}
