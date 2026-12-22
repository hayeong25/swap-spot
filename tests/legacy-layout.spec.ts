import { expect, test } from '@playwright/test';
import baseline from './fixtures/legacy/dashboard-structure.json' with { type: 'json' };
import api from './fixtures/legacy/dashboard-api.json' with { type: 'json' };

for (const [name, viewport] of Object.entries({ desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } })) {
  test.describe(name, () => {
    test.use({ viewport, isMobile: name === 'mobile', hasTouch: name === 'mobile' });

    test('preserves the legacy dashboard panels, periods and currency controls', async ({ page }, testInfo) => {
      await page.route('**/api/rates/latest', (route) => route.fulfill({ json: api.latest }));
      await page.route('**/api/rates/USD?days=*', (route) => route.fulfill({ json: api.history }));
      await page.route('**/api/rates/timing/USD', (route) => route.fulfill({ json: api.timing }));
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(baseline.heading);
      expect(await page.getByRole('heading', { level: 2 }).evaluateAll((headings) =>
        headings.map((heading) => heading.childNodes[0].textContent?.trim())
      )).toEqual(baseline.headings.filter((heading) => heading !== '환율 알림 설정'));
      await expect(page.getByText('화면 표시 중 2분마다 갱신', { exact: true })).toHaveCount(0);

      const cards = page.getByRole('region', { name: '최신 환율 카드' });
      await expect(cards).toContainText('1,400.00원');
      const buttons = cards.getByRole('button');
      await expect(buttons).toHaveCount(baseline.currencies.length);
      expect((await buttons.allTextContents()).sort()).toEqual([...baseline.currencies].sort());
      const periods = page.getByRole('region', { name: '환율 추이 일별 매매기준율' }).locator('[data-days]');
      expect(await periods.evaluateAll((elements) =>
        elements.map((element) => ({ days: Number(element.getAttribute('data-days')), label: element.textContent?.trim() }))
      )).toEqual(baseline.periods);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      await expect(page.getByRole('img', { name: 'USD 1주 일별 매매기준율 추이' })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath('dashboard-' + name + '.jpg'), type: 'jpeg', fullPage: true });
    });
  });
}
