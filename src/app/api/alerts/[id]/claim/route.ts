import { requireAlertOwner } from '@/lib/alert-session';
import { meetsCondition } from '@/lib/rates/alert-rules';
import { jsonBody, requireSameOrigin, respond, validationError } from '@/lib/http';
import { getLatestQuotes } from '@/lib/rates/latest';
import { claimAlert } from '@/lib/storage/alerts';
import { z } from 'zod';

const input = z.object({ currency_code: z.string().optional(), observed_at: z.string().optional() });
const formatRate = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    requireSameOrigin(request);
    await requireAlertOwner();
    const { id } = await context.params;
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id))) {
      throw validationError('alert_id', id, 'Input should be a valid integer', 'path');
    }
    const payload = input.parse(await jsonBody(request));
    const now = new Date();
    const quotes = await getLatestQuotes(now);
    const live = quotes.filter((quote) => quote.quality === 'live' &&
      (!payload.currency_code || quote.currency_code === payload.currency_code) &&
      (!payload.observed_at || quote.quote_at === payload.observed_at));
    if (!live.length) return { triggered: false };

    const { alert, triggered } = await claimAlert(Number(id), (record) => {
      const quote = live.find(({ currency_code }) => currency_code === record.currency_code);
      if (!quote) return false;
      return meetsCondition(record.condition, record.threshold, quote.rate, quote.previous_daily_rate);
    }, now);
    const quote = live.find(({ currency_code }) => currency_code === alert?.currency_code);
    if (!alert || !quote || !triggered) return { triggered: false, last_triggered_at: alert?.last_triggered_at };
    const condition = alert.condition === 'below' ? '목표 환율 이하 도달' :
      alert.condition === 'above' ? '목표 환율 이상 도달' : '환율 변동률 조건 도달';
    return {
      triggered: true, last_triggered_at: alert.last_triggered_at,
      message: alert.currency_code + '/KRW ' + condition + ' · ' + formatRate.format(quote.rate) + '원',
    };
  });
}
