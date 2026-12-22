import { businessDate } from '../src/lib/rates/contracts';
import { collectDailyWindow } from '../src/lib/rates/collect';
import { fetchCanonicalRates } from '../src/lib/rates/daily-source';
import { getHistory, getHistoryCoverage, persistHistory } from '../src/lib/storage/history';

const days = Number(process.argv[2] ?? 90);
if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('Usage: npm run backfill -- [1-365]');
if (!process.env.KOREAEXIM_API_KEY) throw new Error('Set KOREAEXIM_API_KEY before collecting daily rates');

const day = businessDate(new Date());
let existing = await getHistory();
for (let start = 1; start <= days; start += 30) {
  const end = Math.min(days, start + 29);
  const result = await collectDailyWindow(day, existing, fetchCanonicalRates, persistHistory, end, start);
  console.log(JSON.stringify({ start, end, ...result }));
  if (result.failed.length) {
    process.exitCode = 1;
    break;
  }
  existing = await getHistory();
}
const coverage = getHistoryCoverage(await getHistory(), day, Math.min(days, 90));
console.log(JSON.stringify({ coverage }));
if (days >= 90 && coverage.some((currency) => !currency.ready)) process.exitCode = 1;
