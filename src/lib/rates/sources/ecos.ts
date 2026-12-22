import { rateNumber, seoulDate } from './types'

export async function checkEcos(): Promise<boolean> {
  const key = process.env.ECOS_API_KEY?.trim()
  if (!key || key === 'your_api_key_here') return false

  const today = new Date()
  const start = new Date(today.getTime() - 7 * 86_400_000)
  const fromDay = seoulDate(start).replaceAll('-', '')
  const toDay = seoulDate(today).replaceAll('-', '')
  const url = 'https://ecos.bok.or.kr/api/StatisticSearch/' + encodeURIComponent(key)
    + '/json/kr/1/1/731Y001/D/' + fromDay + '/' + toDay + '/0000001'

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000), cache: 'no-store' })
    if (!response.ok) return false
    const data = await response.json()
    const rows: unknown = data?.StatisticSearch?.row
    return Array.isArray(rows) && rows.some((row) =>
      /^\d{8}$/.test(String(row?.TIME)) && rateNumber(row?.DATA_VALUE) !== null,
    )
  } catch {
    return false
  }
}

