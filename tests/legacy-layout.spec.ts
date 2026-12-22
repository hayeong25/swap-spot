import { expect, test } from '@playwright/test';
import baseline from './fixtures/legacy/dashboard-structure.json' with { type: 'json' };
import api from './fixtures/legacy/dashboard-api.json' with { type: 'json' };

for (const [name, viewport] of Object.entries({ desktop: { width: 1280, height: 720 }, mobile: { width: 390, height: 844 } })) {
  test.describe(name, () => {
    test.use({ viewport, isMobile: name === 'mobile', hasTouch: name === 'mobile' });

    test('preserves the legacy dashboard panels, periods and currency controls', async ({ page }, testInfo) => {
      const duplicateKeyErrors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' && message.text().includes('Encountered two children with the same key')) {
          duplicateKeyErrors.push(message.text());
        }
      });
      const timings = { USD: 'HOLD', EUR: 'WAIT', JPY: 'BUY' } as Record<string, string>;
      await page.route('**/api/rates/latest', (route) => route.fulfill({
        json: api.latest.map((quote) => ({ ...quote, timing_recommendation: timings[quote.currency_code] ?? null })),
      }));
      await page.route(/\/api\/rates\/(USD|JPY)\?days=/, (route) => route.fulfill({ json: api.history }));
      await page.route('**/api/rates/travel-timing/USD?*', (route) => route.fulfill({
        json: { recommendation: 'HOLD', urgency: 'relaxed', days_remaining: 30, target_rate: 1380 },
      }));
      await page.route('**/api/rates/forecast/USD', (route) => route.fulfill({
        json: { horizons: [1, 2, 3].map((weeks) => ({
          weeks,
          targets: [1390, 1380, 1370, 1360].map((rate) => ({ rate, label: rate.toLocaleString('ko-KR') + '원', probability: 0.5 })),
        })) },
      }));
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(baseline.heading);
      await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(0);
      const headings = await page.getByRole('heading', { level: 2 }).evaluateAll((items) =>
        items.map((heading) => heading.childNodes[0].textContent?.trim())
      );
      expect(headings.slice(0, 2)).toEqual(['통화별 환율', '환율 추이']);
      expect(headings).toEqual(expect.arrayContaining(baseline.headings.filter((heading) =>
        !['환율 알림 설정', '환율 하락 확률 예측', '환전 타이밍 추천'].includes(heading)
      )));
      await expect(page.getByRole('heading', { name: '환율이 이 가격까지 내려갈까?' })).toBeVisible();
      await expect(page.getByRole('heading', { name: '환율 알림 설정' })).toHaveCount(0);
      await expect(page.getByText('화면 표시 중 2분마다 갱신', { exact: true })).toHaveCount(0);
      await expect(page.locator('#analysis select')).toHaveCount(0);
      await expect(page.locator('#analysis .analysis-currency')).toHaveText(['USD', 'USD']);
      await expect(page.getByRole('heading', { name: '환전 타이밍 추천' })).toHaveCount(0);
      await expect(page.getByText(/신뢰도/)).toHaveCount(0);

      const cards = page.getByRole('region', { name: '통화별 환율' });
      await expect(cards).toContainText('1,400.00원');
      await expect(cards.getByRole('button', { name: /^USD / }).getByText('관망', { exact: true })).toBeVisible();
      await expect(cards.getByRole('button', { name: /^EUR / }).getByText('대기', { exact: true })).toBeVisible();
      await expect(cards.getByRole('button', { name: /^JPY / }).getByText('적기', { exact: true })).toBeVisible();
      await expect(cards.getByRole('button', { name: /^CNH / }).locator('.rate-timing')).toContainText('—');
      await expect(cards.getByText(/하나은행|수출입은행|고시/)).toHaveCount(0);
      const buttons = cards.getByRole('button');
      await expect(buttons).toHaveCount(baseline.currencies.length);
      expect(await buttons.locator('.currency-code').allTextContents()).toEqual(baseline.currencies);
      const periods = page.getByRole('region', { name: '환율 추이 일별 매매기준율' }).locator('[data-days]');
      expect(await periods.evaluateAll((elements) =>
        elements.map((element) => ({ days: Number(element.getAttribute('data-days')), label: element.textContent?.trim() }))
      )).toEqual(baseline.periods);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      await expect(page.getByRole('img', { name: 'USD 1주 일별 매매기준율 추이' })).toBeVisible();
      if (name === 'desktop') {
        await expect(page.locator('.forecast-section .target-row')).toHaveCount(4);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(viewport.height);
        const layout = await page.evaluate(() => {
          const rates = document.querySelector('.rate-table-wrap')!.getBoundingClientRect();
          const chart = document.querySelector('.chart-section')!.getBoundingClientRect();
          const travel = document.querySelector('.travel-planner')!.getBoundingClientRect();
          const forecast = document.querySelector('.forecast-section')!.getBoundingClientRect();
          return {
            chartBesideRates: chart.left > rates.right && chart.top === rates.top,
            analysesBelowChart: travel.top > chart.bottom && forecast.top === travel.top,
            alignedEdges: travel.left === chart.left && forecast.right === chart.right && forecast.bottom === travel.bottom,
          };
        });
        expect(layout).toEqual({ chartBesideRates: true, analysesBelowChart: true, alignedEdges: true });
        const rateRowHeight = () => buttons.first().evaluate((button) => button.getBoundingClientRect().height);
        const chartHeight = () => page.locator('.chart-section').evaluate((chart) => chart.getBoundingClientRect().height);
        const compactChartHeight = await chartHeight();
        await page.setViewportSize({ width: viewport.width, height: 900 });
        await expect.poll(chartHeight).toBeGreaterThan(compactChartHeight + 100);
        await expect.poll(rateRowHeight).toBeLessThanOrEqual(48);
        const rateListBottomGap = await cards.evaluate((card) => {
          const lastRate = card.querySelector('.rate-row:last-child')!;
          return card.getBoundingClientRect().bottom - lastRate.getBoundingClientRect().bottom;
        });
        expect(rateListBottomGap).toBeLessThan(12);
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(900);
        await page.setViewportSize(viewport);
        const departure = page.getByLabel('출발일');
        const firstAvailableDate = await departure.getAttribute('min');
        expect(firstAvailableDate).toBeTruthy();
        await departure.fill(firstAvailableDate!);
        await page.getByRole('button', { name: '환전 분석' }).click();
        await expect(page.locator('.travel-target')).toContainText('1,380.00원');
        await expect(page.locator('.travel-target')).toBeInViewport({ ratio: 1 });
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(viewport.height);
      }
      await page.screenshot({ path: testInfo.outputPath('dashboard-' + name + '.jpg'), type: 'jpeg', fullPage: true });
      const yenValue = cards.getByText('1,260.00원', { exact: true });
      await yenValue.scrollIntoViewIfNeeded();
      const valueBox = (await yenValue.boundingBox())!;
      await page.mouse.click(valueBox.x + valueBox.width / 2, valueBox.y + valueBox.height / 2);
      await expect(cards.getByRole('button', { name: /^JPY/ })).toHaveAttribute('aria-pressed', 'true');
      await expect(cards.getByText(/하나은행|수출입은행|고시/)).toHaveCount(0);
      await expect(page.getByRole('img', { name: 'JPY 1주 일별 매매기준율 추이' })).toBeVisible();
      await expect(page.locator('#chart-currency')).toHaveValue('JPY');
      await expect(page.locator('#analysis .analysis-currency')).toHaveText(['JPY', 'JPY']);
      await expect(page.getByText('차트 도구', { exact: true })).toHaveCount(0);
      expect(duplicateKeyErrors).toEqual([]);
    });
  });
}
