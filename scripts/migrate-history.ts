import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { Client } from 'pg';
import { z } from 'zod';
import { dailyRateSchema } from '../src/lib/rates/contracts';
import { alertRecordSchema, importAlerts } from '../src/lib/storage/alerts';
import { persistHistory } from '../src/lib/storage/history';

const ratesQuery = "SELECT currency_code, rate, tt_buy_rate, tt_sell_rate, spread, source, CAST(rate_date AS TEXT) AS rate_date FROM exchange_rates WHERE source = 'koreaexim' ORDER BY rate_date, fetched_at, id";
const alertsQuery = 'SELECT id, currency_code, condition, threshold, is_active, CAST(last_triggered_at AS TEXT) AS last_triggered_at, CAST(created_at AS TEXT) AS created_at FROM alerts ORDER BY id';
const path = process.argv[2];
const mode = process.argv[3];
const url = process.env.LEGACY_DATABASE_URL;
if ((!path && !url) || (mode && mode !== '--apply') || (path === '--apply')) {
  throw new Error('Usage: npm run migrate -- [file.sqlite or file.json] [--apply], or set LEGACY_DATABASE_URL and pass --postgres');
}

const rawRow = z.record(z.string(), z.unknown());
const exportSchema = z.object({ rates: z.array(rawRow), alerts: z.array(rawRow) });
type LegacyExport = z.infer<typeof exportSchema>;

async function readLegacy(): Promise<LegacyExport> {
  if (url && (!path || path === '--postgres')) {
    const client = new Client({ connectionString: url.replace(/^postgresql\+asyncpg:/, 'postgresql:'), options: '-c default_transaction_read_only=on' });
    await client.connect();
    try {
      await client.query('BEGIN READ ONLY');
      const rates = (await client.query(ratesQuery)).rows;
      const alerts = (await client.query(alertsQuery)).rows;
      await client.query('COMMIT');
      return exportSchema.parse({ rates, alerts });
    } finally {
      await client.end();
    }
  }
  if (!path) throw new Error('Supply a legacy database or JSON export');
  if (path.endsWith('.json')) return exportSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return exportSchema.parse({ rates: db.prepare(ratesQuery).all(), alerts: db.prepare(alertsQuery).all() });
  } finally {
    db.close();
  }
}

function timestamp(value: unknown, defaultOffset: string): string | null {
  if (typeof value !== 'string' || !value) return null;
  const text = value.replace(' ', 'T');
  const explicit = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(text);
  const parsed = new Date(explicit ? text.replace(/([+-]\d{2})$/, '$1:00') : text + defaultOffset);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

const raw = await readLegacy();
const rateRows = new Map<string, z.infer<typeof dailyRateSchema>>();
const alertRows = [];
let rejectedRates = 0;
let rejectedAlerts = 0;
let ambiguousCnh = 0;
for (const row of raw.rates) {
  const parsed = dailyRateSchema.safeParse(row);
  if (!parsed.success || parsed.data.source !== 'koreaexim') {
    rejectedRates += 1;
    continue;
  }
  if (parsed.data.currency_code === 'CNH') {
    ambiguousCnh += 1;
    continue;
  }
  const key = parsed.data.rate_date + '/' + parsed.data.currency_code;
  if (!rateRows.has(key)) rateRows.set(key, parsed.data);
}
for (const row of raw.alerts) {
  const parsed = alertRecordSchema.safeParse({
    ...row,
    is_active: row.is_active === true || row.is_active === 1,
    last_triggered_at: timestamp(row.last_triggered_at, '+09:00'),
    created_at: timestamp(row.created_at, 'Z'),
  });
  if (parsed.success) alertRows.push(parsed.data);
  else rejectedAlerts += 1;
}
const summary = {
  selectedRates: rateRows.size,
  duplicates: raw.rates.length - rateRows.size - rejectedRates - ambiguousCnh,
  rejectedRates,
  ambiguousCnh,
  selectedAlerts: alertRows.length,
  rejectedAlerts,
};
console.log(JSON.stringify(summary));
if (mode === '--apply') {
  console.log(JSON.stringify({ importedRates: await persistHistory([...rateRows.values()]), importedAlerts: await importAlerts(alertRows) }));
}
