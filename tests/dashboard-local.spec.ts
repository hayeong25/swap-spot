import { expect, test, type Page } from '@playwright/test';

const codes = ['USD', 'EUR', 'JPY', 'GBP', 'CNH', 'CHF', 'CAD', 'AUD', 'HKD', 'SGD', 'THB'];
const quote = {
  currency_code: 'USD', rate: 1400, source: 'hanabank', rate_date: '2026-12-22',
  quote_at: '2026-12-22T09:00:00+09:00', updated_at: '2026-12-22T09:00:00+09:00', quality: 'live',
};
const chartRegion = '환율 추이 일별 매매기준율';

function signal() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  return { ready, release };
}

async function show(page: Page, visibilityState: 'hidden' | 'visible') {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visibilityState);
}

test('keyboard selects currency and range, and card refresh preserves the chart', async ({ page }) => {
  let latestCalls = 0;
  let historyCalls = 0;
  await page.clock.install();
  await page.addInitScript(() => {
    const labels = new WeakMap<HTMLCanvasElement, string[]>();
    const originalClear = CanvasRenderingContext2D.prototype.clearRect;
    const originalText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      labels.set(this.canvas, []);
      return originalClear.apply(this, args);
    };
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      // Axis ticks are centered and display dates without the year.
      if (this.textAlign === 'center' && /^\d{2}-\d{2}$/.test(text)) labels.get(this.canvas)?.push(text);
      return originalText.call(this, text, ...args);
    };
    Object.assign(window, { chartLabels: (canvas: HTMLCanvasElement) => labels.get(canvas) ?? [] });
  });
  await page.route('**/api/rates/latest', (route) => {
    latestCalls += 1;
    return route.fulfill({ json: codes.map((currency_code, index) => ({ ...quote, currency_code, rate: quote.rate + index + latestCalls })) });
  });
  const history = ['11', '12'].flatMap((month, index) => Array.from({ length: 24 }, (_, day) => ({
    date: '2026-' + month + '-' + String(day + 1).padStart(2, '0'), rate: 1400 + day + index * 4,
  })));
  await page.route(/\/api\/rates\/[A-Z]{3}\?days=/, (route) => {
    historyCalls += 1;
    const days = Number(new URL(route.request().url()).searchParams.get('days'));
    return route.fulfill({ json: { rates: history.slice(-days) } });
  });
  await page.goto('/');
  const cards = page.getByRole('region', { name: '통화별 환율' });
  const chart = page.getByRole('region', { name: chartRegion });
  await expect(cards.getByRole('button')).toHaveCount(11);
  const yen = cards.getByRole('button', { name: /^JPY / });
  await yen.focus();
  await page.keyboard.press('Enter');
  const month = chart.getByRole('button', { name: '1개월' });
  await month.focus();
  await page.keyboard.press('Enter');
  const quarter = chart.getByRole('button', { name: '3개월' });
  await quarter.focus();
  await page.keyboard.press('Space');
  const canvas = chart.getByRole('img', { name: 'JPY 3개월 일별 매매기준율 추이' });
  await expect(canvas).toBeVisible();
  const labels = () => canvas.evaluate((element: HTMLCanvasElement) =>
    (window as unknown as { chartLabels: (node: HTMLCanvasElement) => string[] }).chartLabels(element));
  await expect.poll(async () => (await labels()).at(0)).toBe('11-01');
  const initial = await labels();
  const callsBefore = historyCalls;
  await page.clock.fastForward(120_000);
  await expect(cards).toContainText('1,402.00원');
  expect(latestCalls).toBe(2);
  expect(historyCalls).toBe(callsBefore);
  expect(await labels()).toEqual(initial);
});

test('forecast starts at one week for each currency and travel analysis keeps the departure date', async ({ page }) => {
  await page.route('**/api/rates/latest', (route) => route.fulfill({ json: [quote] }));
  await page.route(/\/api\/rates\/[A-Z]{3}\?days=/, (route) => route.fulfill({ json: { rates: [] } }));
  await page.route('**/api/rates/travel-timing/*', (route) => {
    const isYen = new URL(route.request().url()).pathname.endsWith('/JPY');
    return route.fulfill({ json: { recommendation: 'BUY', target_rate: isYen ? 900 : 1400 } });
  });
  await page.route('**/api/rates/forecast/*', (route) => {
    const isYen = new URL(route.request().url()).pathname.endsWith('/JPY');
    return route.fulfill({ json: { horizons: [1, 2, 3].map((weeks) => ({
      weeks, targets: [{ rate: 100, label: '100원', probability: (isYen ? 0.5 : 0.2) + weeks / 10 }],
    })) } });
  });

  await page.goto('/');
  const forecast = page.getByRole('region', { name: '환율이 이 가격까지 내려갈까?' });
  await expect(forecast.getByRole('button', { name: '확률 보기' })).toHaveCount(0);
  await expect(forecast.getByRole('button', { name: '1주' })).toHaveAttribute('aria-pressed', 'true');
  await expect(forecast.locator('.target-prob')).toHaveText('30%');
  const departure = page.getByLabel('출발일');
  const date = await departure.getAttribute('min');
  expect(date).toBeTruthy();
  await departure.fill(date!);
  await page.getByRole('button', { name: '환전 분석' }).click();
  await expect(page.locator('.travel-target')).toContainText('1,400.00원');
  await page.getByRole('group', { name: '예측 기간' }).getByRole('button', { name: '2주' }).click();
  await expect(page.locator('.target-prob')).toHaveText('40%');
  await expect(page.locator('#forecast-explanation')).toContainText('2주 안에 한 번이라도');
  await expect(page.locator('.target-row')).toContainText('100원 이하');

  await page.locator('#chart-currency').selectOption('JPY');
  await expect(page.getByRole('button', { name: /^JPY / })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#analysis .analysis-currency')).toHaveText(['JPY', 'JPY']);
  await expect(departure).toHaveValue(date!);
  await expect(page.locator('.travel-target')).toContainText('900.00원');
  await expect(forecast.getByRole('button', { name: '1주' })).toHaveAttribute('aria-pressed', 'true');
  await expect(forecast.locator('.target-prob')).toHaveText('60%');
});

test('mobile card touch shows all currencies and switches the chart to Thai baht', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await page.route('**/api/rates/latest', (route) => route.fulfill({ json: codes.map((currency_code) => ({ ...quote, currency_code })) }));
    await page.route(/\/api\/rates\/[A-Z]{3}\?days=/, (route) => route.fulfill({ json: { rates: [{ date: '2026-12-21', rate: 47 }] } }));
    await page.goto('/');
    const cards = page.getByRole('region', { name: '통화별 환율' });
    await expect(cards.getByRole('button')).toHaveCount(11);
    await cards.getByRole('button', { name: /^THB / }).tap();
    const chart = page.getByRole('region', { name: chartRegion });
    await expect(chart.getByRole('img', { name: /^THB 1주/ })).toBeVisible();
    await chart.getByRole('button', { name: '1개월' }).tap();
    await expect(chart.getByRole('img', { name: /^THB 1개월/ })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('hidden start, in-flight cancellation, fallback, and chart loading, empty and error states', async ({ page }) => {
  let latestCalls = 0;
  const releaseSlowQuote = signal();
  const releaseDaily = signal();
  const releaseTimedOutQuote = signal();
  await page.clock.install();
  await page.addInitScript(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    window.addEventListener('unhandledrejection', (event) => { throw new Error(String(event.reason)); });
  });
  await page.route('**/api/rates/latest', async (route) => {
    latestCalls += 1;
    if (latestCalls === 1) {
      await releaseSlowQuote.ready;
      await route.fulfill({ json: [{ ...quote, rate: 1234 }] }).catch(() => {});
      return;
    }
    if (latestCalls === 2) {
      await route.fulfill({ json: [{ ...quote, rate: 1450, quality: 'delayed' }] });
      return;
    }
    if (latestCalls === 4) {
      await releaseTimedOutQuote.ready;
      await route.fulfill({ json: [{ ...quote, rate: 1235 }] }).catch(() => {});
      return;
    }
    await route.fulfill({ status: 503, json: { detail: '공급자 응답 오류' } });
  });
  await page.route('**/api/rates/USD?days=*', async (route) => {
    const days = new URL(route.request().url()).searchParams.get('days');
    if (days === '7') {
      await releaseDaily.ready;
      await route.fulfill({ json: { rates: [] } });
    } else {
      await route.fulfill({ status: 503, json: { detail: '일별 조회 실패' } });
    }
  });
  await page.goto('/');
  const chart = page.getByRole('region', { name: chartRegion });
  const cards = page.getByRole('region', { name: '통화별 환율' });
  await expect(chart).toContainText('일별 이력을 불러오는 중입니다.');
  await page.clock.fastForward(240_000);
  expect(latestCalls).toBe(0);
  releaseDaily.release();
  await expect(chart).toContainText('선택한 기간의 관측값이 없습니다.');
  await chart.getByRole('button', { name: '1개월' }).click();
  await expect(chart).toContainText('일별 이력을 불러오지 못했습니다.');

  await show(page, 'visible');
  await expect.poll(() => latestCalls).toBe(1);
  const cancellation = page.waitForEvent('requestfailed', { predicate: (request) => request.url().endsWith('/api/rates/latest') });
  await show(page, 'hidden');
  expect((await cancellation).failure()?.errorText).toMatch(/abort/i);
  await page.clock.fastForward(240_000);
  expect(latestCalls).toBe(1);
  await show(page, 'visible');
  await expect(cards).toContainText('1,450.00원');
  await expect(cards).toContainText('지연');
  releaseSlowQuote.release();
  await page.clock.fastForward(120_000);
  await expect(cards).toContainText('공급자 응답 오류');
  await expect(cards).toContainText('1,450.00원');
  await expect(cards).not.toContainText('1,234.00원');

  await page.clock.fastForward(120_000);
  await expect.poll(() => latestCalls).toBe(4);
  const timedOut = page.waitForEvent('requestfailed', { predicate: (request) => request.url().endsWith('/api/rates/latest') });
  await page.clock.fastForward(20_000);
  expect((await timedOut).failure()?.errorText).toMatch(/abort/i);
  releaseTimedOutQuote.release();
  await expect(cards).toContainText('1,450.00원');
  await expect(cards).not.toContainText('1,235.00원');
});
