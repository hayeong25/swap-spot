import { execFileSync } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';

test('SQLite migration dry run, verified rows, alert timestamps and repeat import', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'swap-spot-legacy-'));
  try {
    const source = resolve(root, 'legacy.sqlite');
    const target = resolve(root, 'target');
    const database = new DatabaseSync(source);
    try {
      database.exec(await readFile('tests/fixtures/legacy/migration.sql', 'utf8'));
    } finally {
      database.close();
    }
    const original = await readFile(source);
    const env: NodeJS.ProcessEnv = { ...process.env, RATE_DATA_DIR: target };
    for (const key of ['VERCEL', 'BLOB_STORE_ID', 'BLOB_READ_WRITE_TOKEN', 'LEGACY_DATABASE_URL']) {
      delete env[key];
    }
    const migrate = (...args: string[]) => execFileSync(process.execPath, [
      '--import', 'tsx', 'scripts/migrate-history.ts', source, ...args,
    ], { env, encoding: 'utf8' }).trim().split('\n').map((line) => JSON.parse(line));

    expect(migrate()).toEqual([{
      selectedRates: 2, duplicates: 1, rejectedRates: 1, ambiguousCnh: 1, selectedAlerts: 2, rejectedAlerts: 0,
    }]);
    await expect(access(target)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(migrate('--apply').at(-1)).toEqual({ importedRates: 2, importedAlerts: 2 });
    expect(migrate('--apply').at(-1)).toEqual({ importedRates: 0, importedAlerts: 0 });

    const read = async (file: string) => JSON.parse(await readFile(resolve(target, file), 'utf8'));
    expect((await read('history/v1.json')).rates).toEqual([
      { currency_code: 'CAD', rate_date: '2026-12-21', rate: 1040, tt_buy_rate: 1030, tt_sell_rate: 1050, spread: 20, source: 'koreaexim' },
      { currency_code: 'USD', rate_date: '2026-12-21', rate: 1460, tt_buy_rate: null, tt_sell_rate: null, spread: null, source: 'koreaexim' },
    ]);
    expect(await read('alerts/v1.json')).toMatchObject({
      nextId: 7,
      records: [
        { id: 5, is_active: true, created_at: '2026-12-20T03:00:00.000Z', last_triggered_at: '2026-12-21T02:00:00.000Z' },
        { id: 6, is_active: false, last_triggered_at: null },
      ],
    });
    expect(await readFile(source)).toEqual(original);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
