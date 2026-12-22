import { expect, test } from '@playwright/test';

test('visible polling refreshes the card independently of the 7, 30 and 90 day chart', async ({ page }) => {
  let latestRequests = 0;
  const requestedPeriods: string[] = [];
  const responses: Record<string, { date: string; rate: number }[]> = {
    '7': [{ date: '2026-12-21', rate: 1400 }],
    '30': [{ date: '2026-12-01', rate: 1350 }, { date: '2026-12-21', rate: 1400 }],
    '90': [{ date: '2026-10-01', rate: 1300 }, { date: '2026-12-01', rate: 1350 }, { date: '2026-12-21', rate: 1400 }],
  };
  await page.clock.install();
  await page.route('**/api/rates/latest', async (route) => {
    latestRequests += 1;
    await route.fulfill({ json: [{
      currency_code: 'USD', rate: 1450 + latestRequests, source: 'hanabank',
      rate_date: '2026-12-22', quote_at: '2026-12-22T09:00:00+09:00',
      updated_at: '2026-12-22T09:00:00+09:00', quality: 'live',
    }] });
  });
  await page.route('**/api/rates/USD?days=*', async (route) => {
    const days = new URL(route.request().url()).searchParams.get('days') ?? '';
    requestedPeriods.push(days);
    await route.fulfill({ json: { currency_code: 'USD', rates: responses[days] ?? [] } });
  });
  await page.route('**/api/rates/timing/USD', (route) => route.fulfill({ json: { recommendation: 'HOLD' } }));
  await page.route('**/api/alerts/', (route) => route.fulfill({ status: 401, json: { detail: 'Owner session required' } }));

  await page.goto('/');
  const cards = page.getByRole('region', { name: '최신 환율 카드' });
  const chart = page.getByRole('region', { name: '환율 추이 일별 매매기준율' });
  await expect(cards).toContainText('1,451.00원');
  await expect(chart).toContainText('최근 기준일 2026-12-21');
  await chart.getByText('일별 값 보기').click();
  await expect(chart.locator('tbody tr')).toHaveCount(1);
  await chart.getByRole('button', { name: '1개월' }).click();
  await expect(chart.locator('tbody tr')).toHaveCount(2);
  await chart.getByRole('button', { name: '3개월' }).click();
  await expect(chart.locator('tbody tr')).toHaveCount(3);
  const canvas = chart.getByRole('img', { name: 'USD 3개월 일별 매매기준율 추이' });
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) =>
    element.getContext('2d')?.getImageData(0, 0, element.width, element.height).data.some((value) => value !== 0)
  )).toBe(true);

  await page.clock.fastForward(120_000);
  await expect(cards).toContainText('1,452.00원');
  await expect(chart.locator('tbody tr')).toHaveCount(3);
  await expect(chart.locator('tbody tr').last()).toContainText('1,400.00원');
  await expect(chart.getByRole('button', { name: '3개월' })).toHaveAttribute('aria-pressed', 'true');
  expect(requestedPeriods).toEqual(['7', '30', '90']);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(240_000);
  expect(latestRequests).toBe(2);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(cards).toContainText('1,453.00원');
  expect(latestRequests).toBe(3);
  await expect.poll(() => requestedPeriods).toEqual(['7', '30', '90', '90']);
  await expect(chart.locator('tbody tr').last()).toContainText('1,400.00원');
});


test('the browser alert is available only after owner sign-in and claims a live quote', async ({ page }) => {
  let signedIn = false;
  let claims = 0;
  let latestRequests = 0;
  await page.clock.install();
  await page.route('**/api/rates/latest', (route) => {
    latestRequests += 1;
    return route.fulfill({ json: [{
    currency_code: 'USD',
    rate: 1400,
    source: 'hanabank',
    rate_date: '2026-12-22',
    quote_at: '2026-12-22T09:00:00+09:00',
    updated_at: '2026-12-22T09:00:00+09:00',
    quality: 'live',
    }] });
  });
  await page.route('**/api/rates/USD?days=*', (route) => route.fulfill({ json: { rates: [] } }));
  await page.route('**/api/rates/timing/USD', (route) => route.fulfill({ json: { recommendation: 'HOLD' } }));
  await page.route('**/api/alerts/', (route) => signedIn
    ? route.fulfill({ json: [{ id: 12, currency_code: 'USD', condition: 'below', threshold: 1400 }] })
    : route.fulfill({ status: 401, json: { detail: 'Owner session required' } }));
  await page.route('**/api/alerts/session', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token: 'test-owner-token' });
    signedIn = true;
    await route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/alerts/12/claim', async (route) => {
    claims += 1;
    expect(route.request().postDataJSON()).toEqual({
      currency_code: 'USD', observed_at: '2026-12-22T09:00:00+09:00',
    });
    await route.fulfill({ json: { triggered: true, message: 'USD가 목표 환율에 도달했습니다.' } });
  });
  await page.goto('/');
  const alerts = page.getByRole('region', { name: '환율 알림 설정 (KRW 원화 기준)' });
  await expect(alerts.getByRole('button', { name: '알림 설정 열기' })).toBeVisible();
  await expect(alerts.getByRole('button', { name: '알림 추가' })).toHaveCount(0);
  expect(claims).toBe(0);

  await alerts.getByLabel('알림 관리 토큰').fill('test-owner-token');
  await alerts.getByRole('button', { name: '알림 설정 열기' }).click();
  await expect(alerts.getByRole('button', { name: '알림 추가' })).toBeVisible();
  await expect(alerts.getByRole('status')).toHaveText('USD가 목표 환율에 도달했습니다.');
  expect(claims).toBe(1);
  await page.clock.fastForward(120_000);
  await expect.poll(() => latestRequests).toBe(2);
  expect(claims).toBe(1);
});
