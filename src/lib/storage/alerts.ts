import { z } from 'zod';
import { currencyCodes } from '../rates/contracts';
import { mayTrigger } from '../rates/alert-rules';
import { jsonStore, updateJson } from './blob';

const key = 'alerts/v1.json';
const conditionSchema = z.enum(['below', 'above', 'percent_change']);
const timestamp = z.iso.datetime({ offset: true });
export const alertInputSchema = z.object({
  currency_code: z.string().trim().toUpperCase().pipe(z.enum(currencyCodes)),
  condition: conditionSchema,
  threshold: z.number().positive(),
});
export const alertRecordSchema = alertInputSchema.extend({
  id: z.number().int().positive(),
  is_active: z.boolean(),
  created_at: timestamp,
  last_triggered_at: timestamp.nullable(),
});
export type AlertInput = z.infer<typeof alertInputSchema>;
export type AlertRecord = z.infer<typeof alertRecordSchema>;

const schema = z.object({
  version: z.literal(1), nextId: z.number().int().positive(), records: z.array(alertRecordSchema),
});

function decode(value: unknown) {
  return schema.parse(value ?? { version: 1, nextId: 1, records: [] });
}

export async function listAlerts(): Promise<AlertRecord[]> {
  return decode((await jsonStore().read(key))?.value).records.filter((record) => record.is_active);
}

export async function createAlert(input: AlertInput, now = new Date()): Promise<AlertRecord> {
  return updateJson(jsonStore(), key, decode, (state) => {
    const alert: AlertRecord = {
      ...input, id: state.nextId, is_active: true, created_at: now.toISOString(), last_triggered_at: null,
    };
    return { next: { ...state, nextId: state.nextId + 1, records: [...state.records, alert] }, result: alert };
  });
}

export async function importAlerts(incoming: AlertRecord[]): Promise<number> {
  return updateJson(jsonStore(), key, decode, (state) => {
    const known = new Set(state.records.map((row) => row.id));
    const added = [];
    for (const row of incoming) {
      if (!known.has(row.id)) {
        added.push(row);
        known.add(row.id);
      }
    }
    const nextId = added.reduce((id, row) => Math.max(id, row.id + 1), state.nextId);
    return { next: added.length ? { ...state, nextId, records: [...state.records, ...added] } : undefined, result: added.length };
  });
}

export async function deleteAlert(id: number): Promise<boolean> {
  return updateJson(jsonStore(), key, decode, (state) => {
    if (!state.records.some((record) => record.id === id && record.is_active)) return { result: false };
    const records = state.records.map((record) => record.id === id ? { ...record, is_active: false } : record);
    return { next: { ...state, records }, result: true };
  });
}

export async function claimAlert(
  id: number, applies: (alert: AlertRecord) => boolean, now = new Date(),
): Promise<{ triggered: boolean; alert: AlertRecord | null }> {
  return updateJson<z.infer<typeof schema>, { triggered: boolean; alert: AlertRecord | null }>(jsonStore(), key, decode, (state) => {
    const selected = state.records.find((record) => record.id === id);
    if (!selected || !mayTrigger(selected, now) || !applies(selected)) {
      return { result: { triggered: false, alert: selected ?? null } };
    }
    const updated = { ...selected, last_triggered_at: now.toISOString() };
    const records = state.records.map((record) => record.id === id ? updated : record);
    return { next: { ...state, records }, result: { triggered: true, alert: updated } };
  });
}
