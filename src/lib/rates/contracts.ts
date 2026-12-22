import { z } from 'zod';

export const currencies = {
  USD: { name: '미국 달러', symbol: '$', unit: 1 },
  EUR: { name: '유로', symbol: '€', unit: 1 },
  JPY: { name: '일본 엔', symbol: '¥', unit: 100 },
  GBP: { name: '영국 파운드', symbol: '£', unit: 1 },
  CNH: { name: '중국 위안', symbol: '¥', unit: 1 },
  CHF: { name: '스위스 프랑', symbol: 'Fr', unit: 1 },
  CAD: { name: '캐나다 달러', symbol: 'C$', unit: 1 },
  AUD: { name: '호주 달러', symbol: 'A$', unit: 1 },
  HKD: { name: '홍콩 달러', symbol: 'HK$', unit: 1 },
  SGD: { name: '싱가포르 달러', symbol: 'S$', unit: 1 },
  THB: { name: '태국 바트', symbol: '฿', unit: 1 },
} as const;

export type CurrencyCode = keyof typeof currencies;
export const currencyCodes = Object.keys(currencies) as CurrencyCode[];
const seoulDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });

export const dateSchema = z.iso.date().refine((value) => value >= '0001-01-01');

export function businessDate(now: Date): string {
  return seoulDate.format(now);
}

export function shiftDate(date: string, days: number): string {
  const utc = new Date(date + 'T00:00:00Z');
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

export function isCurrencyCode(currency: string): currency is CurrencyCode {
  return Object.hasOwn(currencies, currency);
}

export const dailyRateSchema = z.object({
  currency_code: z.enum(currencyCodes),
  rate_date: dateSchema,
  rate: z.number().positive(),
  tt_buy_rate: z.number().positive().nullable(),
  tt_sell_rate: z.number().positive().nullable(),
  spread: z.number().finite().nullable(),
  source: z.enum(['koreaexim', 'demo']),
});

export type DailyRate = z.infer<typeof dailyRateSchema>;

export type LatestQuote = {
  currency_code: CurrencyCode;
  currency_name: string;
  base_currency: 'KRW';
  rate: number;
  tt_buy_rate: number | null;
  tt_sell_rate: number | null;
  cash_buy_rate: number | null;
  cash_sell_rate: number | null;
  spread: number | null;
  source: 'koreaexim' | 'hanabank' | 'demo';
  updated_at: string | null;
  rate_date: string;
  quote_at: string | null;
  previous_daily_rate?: number;
  quality: 'live' | 'delayed' | 'daily' | 'unverified';
};
