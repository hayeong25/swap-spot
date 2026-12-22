import { test, expect } from '@playwright/test';
import baseline from './fixtures/legacy/dashboard-structure.json' with { type: 'json' };

test('rate contracts, API docs and private alert lifecycle', async ({ request, baseURL }) => {
  const history = await request.get('/api/rates/usd?days=90');
  expect(history.ok()).toBeTruthy();
  const daily = await history.json();
  expect(daily).toMatchObject({ currency_code: 'USD', period_days: 90, rates: expect.any(Array) });
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    expect(daily.rates.length).toBeGreaterThan(50);
    expect(daily.rates[0]).toMatchObject({ date: expect.any(String), source: 'demo' });
    await Promise.all(baseline.currencies.map(async (code) => {
      const result = await request.get('/api/rates/' + code + '?days=90');
      expect(result.ok()).toBeTruthy();
      const series = await result.json();
      expect(series.currency_code).toBe(code);
      expect(series.rates.length).toBeGreaterThan(50);
      expect(series.rates[0]).toMatchObject({
        source: 'demo', rate: expect.any(Number), tt_buy_rate: null, tt_sell_rate: null, spread: null,
      });
    }));
  }
  for (const prefix of ['', 'timing/', 'forecast/']) {
    const invalid = await request.get('/api/rates/' + prefix + 'US1');
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toEqual({ detail: 'Invalid currency code' });
  }
  for (const days of [0, 366, 500]) {
    const invalid = await request.get('/api/rates/USD?days=' + days);
    expect(invalid.status()).toBe(422);
    expect(await invalid.json()).toMatchObject({ detail: [{ loc: ['query', 'days'] }] });
  }
  const defaultHistory = await request.get('/api/rates/ZZZ');
  expect(defaultHistory.ok()).toBeTruthy();
  expect(await defaultHistory.json()).toEqual({ currency_code: 'ZZZ', period_days: 30, rates: [] });
  expect((await request.get('/api/rates/travel-timing/USD?travel_date=2026-02-29')).status()).toBe(422);
  expect((await request.get('/api/alerts/')).status()).toBe(401);
  expect((await request.post('/api/internal/collect-daily')).status()).toBe(401);
  expect((await request.get('/openapi.json')).ok()).toBeTruthy();
  expect((await request.get('/docs/assets/swagger-ui-bundle.js')).ok()).toBeTruthy();
  expect((await request.get('/docs')).ok()).toBeTruthy();

  const headers = { origin: baseURL! };
  const token = process.env.PLAYWRIGHT_ALERT_TOKEN ?? 'local-integration-test-owner-token-swap-spot';
  const session = await request.post('/api/alerts/session', { headers, data: { token } });
  expect(session.ok()).toBeTruthy();
  expect(session.headers()['set-cookie']).toContain('HttpOnly');

  for (const input of [{ condition: 'invalid', threshold: 1000 }, { condition: 'below', threshold: 0 }]) {
    const invalid = await request.post('/api/alerts/', { headers, data: { currency_code: 'USD', ...input } });
    expect(invalid.status()).toBe(422);
    expect(await invalid.json()).toMatchObject({ detail: [{ loc: ['body', input.threshold === 0 ? 'threshold' : 'condition'] }] });
  }
  const created = await request.post('/api/alerts/', {
    headers, data: { currency_code: ' usd ', condition: 'below', threshold: 1000 },
  });
  expect(created.ok()).toBeTruthy();
  const alert = await created.json();
  expect(alert).toMatchObject({ currency_code: 'USD', condition: 'below', last_triggered_at: null });
  expect(await (await request.get('/api/alerts/')).json()).toContainEqual(alert);

  expect((await request.delete('/api/alerts/' + alert.id, { headers: { origin: 'https://example.invalid' } })).status()).toBe(403);
  expect((await request.delete('/api/alerts/' + alert.id, { headers })).ok()).toBeTruthy();
  expect((await request.delete('/api/alerts/' + alert.id, { headers })).status()).toBe(404);
  expect((await request.delete('/api/alerts/session', { headers })).ok()).toBeTruthy();
  expect((await request.get('/api/alerts/')).status()).toBe(401);
});
