export type UpstreamRate = {
  currency_code: string
  rate: number
  tt_buy_rate: number | null
  tt_sell_rate: number | null
  cash_buy_rate: number | null
  cash_sell_rate: number | null
  spread: number | null
  source: 'koreaexim' | 'hanabank' | 'ecos'
  rate_date: string
  quote_at: string | null
  fetched_at: string
}

const koreanDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' })

export function seoulDate(date = new Date()): string {
  return koreanDate.format(date)
}

export function rateNumber(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (typeof value === 'string' && !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value.trim())) return null
  const rate = Number(String(value).replaceAll(',', ''))
  return Number.isFinite(rate) && rate > 0 ? rate : null
}

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(value + 'T00:00:00Z')
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().startsWith(value)
}

