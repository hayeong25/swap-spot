export { currencies, currencyCodes } from '../../lib/rates/contracts';
import type { CurrencyCode } from '../../lib/rates/contracts';
import type { Recommendation } from '../../lib/analysis/timing';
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
  timing_recommendation?: Recommendation | null;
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
const seoulDate = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Seoul',
});

export function won(rate?: number | null) {
  return rate == null || !Number.isFinite(rate) ? '—' : numberFormat.format(rate) + '원';
}

export function dateInSeoul(daysFromToday = 0) {
  return seoulDate.format(new Date(Date.now() + daysFromToday * 86_400_000));
}
