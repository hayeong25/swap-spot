import { expect, test } from '@playwright/test';

test('visible polling refreshes the card independently of the 7, 30 and 90 day chart', async ({ page }) => {
  let latestRequests = 0;
  const requestedPeriods: string[] = [];
  const responses: Record<string, { date: string; rate: number }[]> = {
    '7': [{ date: '2026-12-21', rate: 1400 }],
    '30': [{ date: '2026-12-01', rate: 1350 }, { date: '2026-12-21', rate: 1401 }],
    '90': [{ date: '2026-10-01', rate: 1300 }, { date: '2026-12-01', rate: 1350 }, { date: '2026-12-21', rate: 1402 }],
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

  await page.goto('/');
  const cards = page.getByRole('region', { name: '통화별 환율' });
  const chart = page.getByRole('region', { name: '환율 추이 일별 매매기준율' });
  await expect(cards).toContainText('1,451.00원');
  await expect(chart.getByText(/최근 기준일/)).toHaveCount(0);
  await expect(chart.getByText('일별 값 보기', { exact: true })).toHaveCount(0);
  await expect(chart.locator('.chart-rate')).toHaveText('1,400.00원');
  await chart.getByRole('button', { name: '1개월' }).click();
  await expect(chart.locator('.chart-rate')).toHaveText('1,401.00원');
  await chart.getByRole('button', { name: '3개월' }).click();
  await expect(chart.locator('.chart-rate')).toHaveText('1,402.00원');
  const canvas = chart.getByRole('img', { name: 'USD 3개월 일별 매매기준율 추이' });
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) =>
    element.getContext('2d')?.getImageData(0, 0, element.width, element.height).data.some((value) => value !== 0)
  )).toBe(true);

  await page.clock.fastForward(120_000);
  await expect(cards).toContainText('1,452.00원');
  await expect(chart.locator('.chart-rate')).toHaveText('1,402.00원');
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
  await expect(chart.locator('.chart-rate')).toHaveText('1,402.00원');
});
