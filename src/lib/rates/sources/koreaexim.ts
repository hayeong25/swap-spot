import { rateNumber, validDate, type UpstreamRate } from './types'

const URL_STRING = 'https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON'

export async function fetchDaily(date: string): Promise<UpstreamRate[]> {
  if (!validDate(date)) throw new Error('Invalid Korea Exim reference date')
  const key = process.env.KOREAEXIM_API_KEY?.trim()
  if (!key || key === 'your_api_key_here') throw new Error('Korea Exim API key is missing')

  const url = new URL(URL_STRING)
  url.search = new URLSearchParams({
    authkey: key,
    searchdate: date.replaceAll('-', ''),
    data: 'AP01',
  }).toString()

  let response: Response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8_000), cache: 'no-store' })
  } catch {
    throw new Error('Korea Exim request failed')
  }
  if (!response.ok) throw new Error('Korea Exim returned HTTP ' + response.status)

  const rows: unknown = await response.json().catch(() => null)
  if (!Array.isArray(rows)) throw new Error('Korea Exim returned invalid data')
  const fetchedAt = new Date().toISOString()
  const rates: UpstreamRate[] = []
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue
    if (String(row.result) === '3') throw new Error('Korea Exim authentication failed')
    if (String(row.result) === '4') throw new Error('Korea Exim daily request limit reached')
    if (String(row.result) !== '1') throw new Error('Korea Exim rejected the request')

    const currency = typeof row.cur_unit === 'string'
      ? row.cur_unit.trim().match(/^([A-Z]{3})(?:\s*\(100\))?$/)
      : null
    const rate = rateNumber(row.deal_bas_r)
    if (!currency || rate === null) continue
    const ttBuy = rateNumber(row.ttb)
    const ttSell = rateNumber(row.tts)
    rates.push({
      currency_code: currency[1],
      rate,
      tt_buy_rate: ttBuy,
      tt_sell_rate: ttSell,
      cash_buy_rate: null,
      cash_sell_rate: null,
      spread: ttBuy === null || ttSell === null ? null : Number((ttSell - ttBuy).toFixed(2)),
      source: 'koreaexim',
      rate_date: date,
      quote_at: null,
      fetched_at: fetchedAt,
    })
  }
  if (rows.length > 0 && rates.length === 0) throw new Error('Korea Exim supplied no parseable rate rows')
  return rates
}

