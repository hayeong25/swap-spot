import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getHistoryCoverage, latestBefore, mergeDailyRates, selectDailyRates, summarizeHistory } from '../src/lib/storage/history';
import { jsonStore, LocalJsonStore } from '../src/lib/storage/blob';
import { businessDate, shiftDate, type DailyRate } from '../src/lib/rates/contracts';

const paths: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  for (const path of paths.splice(0)) await rm(path, { recursive: true, force: true });
});

function point(date: string, rate: number): DailyRate {
  return {
    currency_code: 'USD', rate_date: date, rate, source: 'koreaexim',
    tt_buy_rate: null, tt_sell_rate: null, spread: null,
  };
}

describe('daily history', () => {
  it('updates by real source date without inserting weekend points', () => {
    const history = mergeDailyRates([point('2026-12-18', 1450)], [
      point('2026-12-21', 1440), point('2026-12-18', 1451),
    ]);
    expect(selectDailyRates(history, 'USD', '2026-12-22', 7).map(({ date, rate }) => [date, rate]))
      .toEqual([['2026-12-18', 1451], ['2026-12-21', 1440]]);
    expect(latestBefore(history, 'USD', '2026-12-21')?.rate).toBe(1451);
  });

  it('computes date windows in Seoul at UTC day boundaries', () => {
    expect(businessDate(new Date('2026-12-21T15:00:00Z'))).toBe('2026-12-22');
    expect(shiftDate('2024-03-01', -1)).toBe('2024-02-29');
  });

  it('reports missing canonical series and keeps only two observations per currency in the polling snapshot', () => {
    const rows = [point('2026-12-16', 1450), point('2026-12-17', 1451), point('2026-12-18', 1452)];
    expect(summarizeHistory(rows).map(({ rate }) => rate)).toEqual([1451, 1452]);
    expect(getHistoryCoverage(rows, '2026-12-22', 90).find((currency) => currency.currency === 'USD'))
      .toMatchObject({ points: 3, first: '2026-12-16', last: '2026-12-18', ready: false });
    expect(getHistoryCoverage(rows, '2026-12-22', 90).find((currency) => currency.currency === 'CNH'))
      .toMatchObject({ points: 0, ready: false });
  });
});

it('rejects a stale write and leaves the winning value readable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'swap-spot-test-'));
  paths.push(directory);
  const first = new LocalJsonStore(directory);
  const other = new LocalJsonStore(directory);
  await first.write('alerts/v1.json', { value: 1 }, null);
  const snapshot = await first.read('alerts/v1.json');
  expect(snapshot?.value).toEqual({ value: 1 });
  await other.write('alerts/v1.json', { value: 2 }, snapshot!.etag);
  await expect(first.write('alerts/v1.json', { value: 3 }, snapshot!.etag)).rejects.toThrow(/changed/);
  expect((await first.read('alerts/v1.json'))?.value).toEqual({ value: 2 });
});

it('uses the strong Blob ETag for conditional writes', async () => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'vercel_blob_rw_teststore_example');
  vi.stubEnv('BLOB_STORE_ID', undefined);
  vi.stubEnv('VERCEL_OIDC_TOKEN', undefined);
  const etag = '"history-v1"';
  const fetchBlob = vi.fn(async (_url: string, request: RequestInit) => {
    const headers = new Headers(request.headers);
    if (request.method === 'GET') {
      const uncompressed = headers.get('accept-encoding') === 'identity';
      return Response.json({ version: 1 }, { headers: { etag: uncompressed ? etag : 'W/' + etag } });
    }
    expect(headers.get('x-if-match')).toBe(etag);
    return Response.json({ etag: '"history-v2"' });
  });
  vi.stubGlobal('fetch', fetchBlob);
  const store = jsonStore();
  const snapshot = await store.read('history/v1.json');
  expect(snapshot).toEqual({ value: { version: 1 }, etag });
  await store.write('history/v1.json', { version: 2 }, etag);
  expect(fetchBlob).toHaveBeenCalledTimes(2);
});
