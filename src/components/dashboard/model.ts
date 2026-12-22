export { currencies, currencyCodes } from '../../lib/rates/contracts';
import type { CurrencyCode } from '../../lib/rates/contracts';
export type Currency = CurrencyCode;

export type LatestQuote = {
  currency_code: Currency;
  rate: number;
  source: string;
  updated_at: string | null;
  rate_date?: string;
  quote_at?: string | null;
  previous_daily_rate?: number;
  quality?: 'live' | 'delayed' | 'daily' | 'unverified';
};

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function getJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: unknown } | null;
    const message = typeof body?.detail === 'string' ? body.detail : '요청을 처리하지 못했습니다.';
    throw new HttpError(response.status, message);
  }
  return await response.json() as T;
}

const numberFormat = new Intl.NumberFormat('ko-KR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const seoulDateTime = new Intl.DateTimeFormat('ko-KR', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul',
});
const seoulDate = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Seoul',
});

export function won(rate?: number | null) {
  return rate == null || !Number.isFinite(rate) ? '—' : numberFormat.format(rate) + '원';
}

export function seoulTime(value: string | null) {
  if (!value) return '확인 불가';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '확인 불가' : seoulDateTime.format(date);
}

export function dateInSeoul(daysFromToday = 0) {
  return seoulDate.format(new Date(Date.now() + daysFromToday * 86_400_000));
}
