import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { businessDate, currencyCodes, shiftDate, type CurrencyCode, type DailyRate } from '../src/lib/rates/contracts';

const service = vi.hoisted(() => ({
  read: vi.fn(), put: vi.fn(), daily: vi.fn(), hana: vi.fn(), authorize: vi.fn(),
}));
vi.mock('@vercel/blob', () => ({
  get: service.read, put: service.put,
  BlobPreconditionFailedError: class BlobPreconditionFailedError extends Error {},
}));
vi.mock('../src/lib/rates/daily-source', () => ({ fetchCanonicalRates: service.daily }));
vi.mock('../src/lib/rates/sources/hanabank', () => ({ fetchHanaQuotes: service.hana }));
vi.mock('../src/lib/alerts/session', () => ({ requireAlertOwner: service.authorize }));

const historyKey = 'history/v1.json';
const alertsKey = 'alerts/v1.json';
const docs = new Map<string, { body: string; etag: string }>();
let revision = 0;

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  docs.clear();
  revision = 0;
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'fixture-token');
  vi.stubEnv('CRON_SECRET', 'fixture-cron-secret');
  vi.stubEnv('VERCEL', '');
  service.read.mockImplementation(async (key: string) => {
    const record = docs.get(key);
    return record ? { statusCode: 200, stream: new Response(record.body).body, blob: { etag: record.etag } } : null;
  });
  const { BlobPreconditionFailedError } = await import('@vercel/blob');
  service.put.mockImplementation(async (key: string, body: string, options: { allowOverwrite: boolean; ifMatch?: string }) => {
    const existing = docs.get(key);
    if ((!options.allowOverwrite && existing) || (options.ifMatch && options.ifMatch !== existing?.etag)) {
      throw new BlobPreconditionFailedError();
    }
    docs.set(key, { body, etag: String(++revision) });
  });
});
afterEach(() => vi.unstubAllEnvs());

function row(date: string, currency_code: CurrencyCode = 'USD', rate = 1400): DailyRate {
  return { currency_code, rate_date: date, rate, source: 'koreaexim', spread: null, tt_buy_rate: null, tt_sell_rate: null };
}

function schedule(scheduledAt = '2026-12-20T15:00:00Z', secret = 'fixture-cron-secret') {
  return new Request('https://swap.test/api/internal/collect-daily', {
    method: 'POST', headers: { authorization: 'Bearer ' + secret, 'ce-vssscheduledat': scheduledAt },
  });
}

function claimRequest() {
  return new Request('https://swap.test/api/alerts/1/claim', {
    method: 'POST', body: JSON.stringify({ currency_code: 'USD' }),
    headers: { origin: 'https://swap.test', 'content-type': 'application/json' },
  });
}
const id = (value: number) => ({ params: Promise.resolve({ id: String(value) }) });

describe('daily collection and independent latest rates', () => {
  it('checks the secret and scheduled timestamp before touching storage and selects Monday in KST', async () => {
    const { POST } = await import('../src/app/api/internal/collect-daily/route');
    expect((await POST(schedule(undefined, 'wrong'))).status).toBe(401);
    expect((await POST(schedule('not-a-date'))).status).toBe(400);
    expect(service.read).not.toHaveBeenCalled();
    expect(service.daily).not.toHaveBeenCalled();

    service.daily.mockResolvedValue([]);
    const response = await POST(schedule());
    expect(response.status).toBe(200);
    expect(service.daily.mock.calls.map(([date]) => date))
      .toEqual(['2026-12-18', '2026-12-17', '2026-12-16', '2026-12-15', '2026-12-14']);
    expect(await response.json()).toEqual({
      changed: 0, missing: ['2026-12-18', '2026-12-17', '2026-12-16', '2026-12-15', '2026-12-14'], failed: [],
    });
    expect(service.put).not.toHaveBeenCalled();
  });

  it('preserves prior history across consecutive closures, partial coverage and invalid provider dates', async () => {
    const { POST } = await import('../src/app/api/internal/collect-daily/route');
    const { getHistory, persistHistory } = await import('../src/lib/storage/history');
    await persistHistory([row('2026-12-11', 'USD', 1337)]);
    service.daily.mockImplementation(async (date: string) => {
      if (date === '2026-12-18') return [row(date)];
      if (date === '2026-12-16') return [row('2026-12-01')];
      return [];
    });
    const first = await POST(schedule());
    expect(first.status).toBe(502);
    expect(await first.json()).toEqual({
      changed: 1, missing: ['2026-12-17', '2026-12-15', '2026-12-14'], failed: ['2026-12-16'],
    });

    service.daily.mockImplementation(async (date: string) =>
      date === '2026-12-18' || date === '2026-12-16' ? currencyCodes.map((code) => row(date, code)) : []);
    const retry = await POST(schedule());
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ changed: 21, failed: [] });
    expect((await getHistory()).filter((point) => point.currency_code === 'USD').map((point) => point.rate_date))
      .toEqual(['2026-12-11', '2026-12-16', '2026-12-18']);

    service.daily.mockClear();
    service.put.mockClear();
    const duplicate = await POST(schedule());
    expect(await duplicate.json()).toMatchObject({ changed: 0, failed: [] });
    expect(service.daily.mock.calls.map(([date]) => date)).toEqual(['2026-12-17', '2026-12-15', '2026-12-14']);
    expect(service.put).not.toHaveBeenCalled();
  });


  it('serves 7, 30, 90 and 365 day windows and reports invalid day ranges', async () => {
    const { GET } = await import('../src/app/api/rates/[currency]/route');
    const { persistHistory } = await import('../src/lib/storage/history');
    const today = businessDate(new Date());
    await persistHistory([1, 7, 8, 30, 31, 90, 91, 365, 366].map((offset) => row(shiftDate(today, -offset))));
    for (const [days, count] of [[7, 2], [30, 4], [90, 6], [365, 8]]) {
      const response = await GET(new Request('https://swap.test/api/rates/USD?days=' + days), {
        params: Promise.resolve({ currency: 'USD' }),
      });
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result).toMatchObject({ currency_code: 'USD', period_days: days });
      expect(result.rates).toHaveLength(count);
      expect(result.rates[0]).toMatchObject({ date: shiftDate(today, -days), tt_buy_rate: null, spread: null });
    }
    for (const days of [0, 366]) {
      const response = await GET(new Request('https://swap.test/api/rates/USD?days=' + days), {
        params: Promise.resolve({ currency: 'USD' }),
      });
      expect(response.status).toBe(422);
    }
  });

  it('selects all 11 sufficiently covered provider series and shows daily fallback without a persistent write', async () => {
    const { getHistoryCoverage, persistHistory } = await import('../src/lib/storage/history');
    const { getLatestQuotes } = await import('../src/lib/rates/latest');
    const today = '2026-12-21';
    const rows = Array.from({ length: 90 }, (_, i) => shiftDate(today, i - 90))
      .filter((date) => ![0, 6].includes(new Date(date).getUTCDay()))
      .flatMap((date) => currencyCodes.map((code) => row(date, code)));
    expect(getHistoryCoverage(rows, today, 90)).toHaveLength(11);
    expect(getHistoryCoverage(rows, today, 90).every((item) => item.ready)).toBe(true);
    expect(getHistoryCoverage(rows.filter((point) => point.currency_code !== 'CNH'), today, 90)
      .find((item) => item.currency === 'CNH')?.ready).toBe(false);
    await persistHistory(rows);
    const quoteAt = '2026-12-21T00:00:00.000Z';
    service.hana.mockResolvedValue([{
      ...row(today, 'USD', 1420), source: 'hanabank', quote_at: quoteAt, fetched_at: quoteAt,
      cash_buy_rate: null, cash_sell_rate: null,
    }]);
    service.put.mockClear();
    const quotes = await getLatestQuotes(new Date('2026-12-21T00:05:00.000Z'));
    expect(quotes.map((item) => item.currency_code)).toEqual(currencyCodes);
    expect(quotes.find((item) => item.currency_code === 'USD')).toMatchObject({
      rate: 1420, source: 'hanabank', quality: 'live', previous_daily_rate: 1400,
    });
    expect(quotes.find((item) => item.currency_code === 'CNH')).toMatchObject({
      rate_date: '2026-12-18', source: 'koreaexim', quality: 'daily', quote_at: null,
    });
    const staleQuotes = await getLatestQuotes(new Date('2026-12-21T00:16:00.000Z'));
    expect(staleQuotes.find((item) => item.currency_code === 'USD')).toMatchObject({ quality: 'delayed' });
    expect(staleQuotes.find((item) => item.currency_code === 'USD')?.previous_daily_rate).toBeUndefined();
    expect(service.put).not.toHaveBeenCalled();
  });

  it('adds timing to the latest rates from one provider snapshot and omits it for short series', async () => {
    const { persistHistory } = await import('../src/lib/storage/history');
    const { getLatestQuotesWithTiming } = await import('../src/lib/analysis/input');
    const today = '2026-12-21';
    const history = Array.from({ length: 20 }, (_, index) => row(shiftDate(today, index - 20)));
    await persistHistory([...history, ...history.slice(1).map((point) => ({ ...point, currency_code: 'CNH' as const }))]);
    const quoteAt = '2026-12-21T00:00:00.000Z';
    service.hana.mockResolvedValue([{
      ...row(today, 'USD', 1400), source: 'hanabank', quote_at: quoteAt, fetched_at: quoteAt,
      cash_buy_rate: null, cash_sell_rate: null,
    }]);

    const quotes = await getLatestQuotesWithTiming(new Date('2026-12-21T00:05:00.000Z'));
    expect(quotes).toMatchObject([
      { currency_code: 'USD', rate: 1400, timing_recommendation: 'HOLD' },
      { currency_code: 'CNH', rate: 1400, timing_recommendation: null },
    ]);
    expect(service.hana).toHaveBeenCalledTimes(1);
  });
});

describe('storage failures, restore and alert concurrency', () => {
  it('keeps the previous snapshot on a write denial, rejects invalid history and restores a saved version', async () => {
    const { getHistory, persistHistory } = await import('../src/lib/storage/history');
    await persistHistory([row('2026-12-18')]);
    const backup = docs.get(historyKey)!;
    service.put.mockRejectedValueOnce(new Error('blob write forbidden'));
    await expect(persistHistory([row('2026-12-21')])).rejects.toThrow('forbidden');
    expect(docs.get(historyKey)).toEqual(backup);

    docs.set(historyKey, { body: '{"version":1,"rates":[{"currency_code":"USD","rate":-1}]}', etag: 'corrupt' });
    service.put.mockClear();
    await expect(persistHistory([row('2026-12-21')])).rejects.toThrow();
    expect(service.put).not.toHaveBeenCalled();

    docs.set(historyKey, backup);
    service.read.mockRejectedValueOnce(new Error('blob read forbidden'));
    await expect(getHistory()).rejects.toThrow('forbidden');
    expect(await getHistory()).toEqual([row('2026-12-18')]);
    expect(await persistHistory([row('2026-12-21')])).toBe(1);
  });

  it('commits one browser claim across simultaneous requests and prevents a stale claim from undoing deletion', async () => {
    const { POST } = await import('../src/app/api/alerts/[id]/claim/route');
    const { createAlert, claimAlert, deleteAlert, listAlerts } = await import('../src/lib/storage/alerts');
    const { getLatestQuotes } = await import('../src/lib/rates/latest');
    const now = new Date();
    const quoteAt = now.toISOString();
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
    service.hana.mockResolvedValue([{
      ...row(date), source: 'hanabank', quote_at: quoteAt, fetched_at: quoteAt,
      cash_buy_rate: null, cash_sell_rate: null,
    }]);
    expect((await getLatestQuotes()).find(({ currency_code }) => currency_code === 'USD')?.quality).toBe('live');
    const first = await createAlert({ currency_code: 'USD', condition: 'below', threshold: 1400 });
    const replies = await Promise.all([
      POST(claimRequest(), id(first.id)), POST(claimRequest(), id(first.id)),
    ]);
    expect(replies.map(({ status }) => status)).toEqual([200, 200]);
    const results = await Promise.all(replies.map((response) => response.json()));
    expect(results.map(({ triggered }) => triggered).sort()).toEqual([false, true]);
    expect(results[0].last_triggered_at).toBe(results[1].last_triggered_at);

    const other = await createAlert({ currency_code: 'USD', condition: 'below', threshold: 1400 });
    const deleting = deleteAlert(other.id);
    const claiming = claimAlert(other.id, () => true);
    expect(await deleting).toBe(true);
    expect((await claiming).triggered).toBe(false);
    expect((await listAlerts()).map(({ id }) => id)).toEqual([first.id]);
    expect(JSON.parse(docs.get(alertsKey)!.body).records.find((record: { id: number }) => record.id === other.id))
      .toMatchObject({ is_active: false, last_triggered_at: null });
  });
});

