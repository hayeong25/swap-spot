import { DomUtils, parseDocument } from 'htmlparser2'
import { rateNumber, seoulDate, validDate, type UpstreamRate } from './types'

const URL_STRING = 'https://www.kebhana.com/cms/rate/wpfxd651_01i_01.do'
const MAX_HEADER_SPAN = 30
const headers = {
  Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
  'Accept-Language': 'ko-KR,ko;q=0.9',
  Referer: 'https://www.kebhana.com/',
}

type HtmlElement = ReturnType<typeof DomUtils.getElementsByTagName>[number]

function children(element: HtmlElement, ...tags: string[]): HtmlElement[] {
  return element.children.filter((child): child is HtmlElement => "name" in child && tags.includes(child.name))
}

function headerLabels(table: HtmlElement): string[] {
  const grid: string[][] = []
  children(table, 'thead').flatMap((head) => children(head, 'tr')).forEach((row, rowIndex) => {
    const rowLabels = grid[rowIndex] ?? (grid[rowIndex] = [])
    let column = 0
    for (const cell of children(row, 'th', 'td')) {
      while (rowLabels[column] !== undefined) column += 1
      const rowSpan = Number(cell.attribs.rowspan ?? 1)
      const columnSpan = Number(cell.attribs.colspan ?? 1)
      if (![rowSpan, columnSpan].every((span) => Number.isInteger(span) && span > 0 && span <= MAX_HEADER_SPAN)) continue
      const label = DomUtils.textContent(cell).replaceAll(/\s+/g, '')
      for (let vertical = 0; vertical < rowSpan; vertical += 1) {
        const cells = grid[rowIndex + vertical] ?? (grid[rowIndex + vertical] = [])
        for (let horizontal = 0; horizontal < columnSpan; horizontal += 1) cells[column + horizontal] = label
      }
      column += columnSpan
    }
  })

  const width = Math.max(0, ...grid.map((labels) => labels.length))
  return Array.from({ length: width }, (_, index) =>
    [...new Set(grid.map((row) => row[index]).filter(Boolean))].join('/'),
  )
}

function publishedTime(document: ReturnType<typeof parseDocument>): string | null {
  const labels = DomUtils.getElementsByTagName(
    (tag) => ['em', 'strong', 'dt', 'th'].includes(tag),
    document.children,
  )
  for (const label of labels) {
    if (!/^고시\s*(일시|일자|시각|시간)\s*[:：]?$/.test(DomUtils.textContent(label).trim())) continue
    if (!label.parent) continue
    const text = DomUtils.textContent(label.parent).replaceAll(/\s+/g, '')
    const match = text.match(/(\d{4})[년./-](\d{1,2})[월./-](\d{1,2})일?[^0-9]*(\d{1,2})[시:](\d{1,2})[분:](\d{1,2})초?/)
    if (!match) continue
    const [, year, month, day, hour, minute, second] = match
    const date = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
    if (!validDate(date) || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) continue
    return date + 'T' + [hour, minute, second].map((part) => part.padStart(2, '0')).join(':') + '+09:00'
  }
  return null
}

export function parseHanaQuotes(html: string, fetchedAt = new Date()): UpstreamRate[] {
  const document = parseDocument(html)
  const quoteAt = publishedTime(document)
  const rates = new Map<string, UpstreamRate>()
  for (const table of DomUtils.getElementsByTagName('table', document.children)) {
    const labels = headerLabels(table)
    const currency = labels.findIndex((label) => /^통화(?:명|코드)?$/.test(label))
    const base = labels.findIndex((label) => label === '매매기준율')
    if (currency < 0 || base < 0) continue
    const cashBuy = labels.findIndex((label) => /현찰\/파실때(?:\/환율)?$/.test(label))
    const cashSell = labels.findIndex((label) => /현찰\/사실때(?:\/환율)?$/.test(label))
    const ttBuy = labels.findIndex((label) => /송금(?:\(전신환\))?\/(?:받을때|받으실때)$/.test(label))
    const ttSell = labels.findIndex((label) => /송금(?:\(전신환\))?\/(?:보낼때|보내실때)$/.test(label))
    for (const row of children(table, 'tbody').flatMap((body) => children(body, 'tr'))) {
      const cells = children(row, 'td', 'th')
      const code = DomUtils.textContent(cells[currency] ?? []).match(/\b[A-Z]{3}\b/)?.[0]
      const rateAt = (index: number) => rateNumber(DomUtils.textContent(cells[index] ?? []))
      const rate = rateAt(base)
      if (!code || rate === null || rates.has(code)) continue
      const buy = rateAt(cashBuy)
      const sell = rateAt(cashSell)
      rates.set(code, {
        currency_code: code,
        rate,
        tt_buy_rate: rateAt(ttBuy),
        tt_sell_rate: rateAt(ttSell),
        cash_buy_rate: buy,
        cash_sell_rate: sell,
        spread: buy === null || sell === null ? null : Number((sell - buy).toFixed(2)),
        source: 'hanabank',
        rate_date: quoteAt?.slice(0, 10) ?? '',
        quote_at: quoteAt,
        fetched_at: fetchedAt.toISOString(),
      })
    }
  }
  return [...rates.values()]
}

async function fetchTable(url: string | URL, method: 'POST' | 'GET', body?: URLSearchParams) {
  const response = await fetch(url, {
    method,
    body,
    headers,
    signal: AbortSignal.timeout(5_000),
    cache: 'no-store',
  })
  const contentType = response.headers.get('content-type')
  if (!response.ok || !contentType?.toLowerCase().includes('text/html')) return []
  const charset = contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? 'utf-8'
  return parseHanaQuotes(new TextDecoder(charset).decode(await response.arrayBuffer()))
}

export async function fetchHanaQuotes(): Promise<UpstreamRate[]> {
  const date = seoulDate().replaceAll('-', '')
  const form = new URLSearchParams({
    ajax: 'true',
    curCd: '',
    pbldDvCd: '0',
    inqStrDt: date,
    inqEndDt: date,
    tmpInqStrDt: '',
    tmpInqEndDt: '',
  })
  try {
    const rates = await fetchTable(URL_STRING, 'POST', form)
    if (rates.length) return rates
  } catch {
    // An unusable POST may still have a usable GET response.
  }

  const fallback = new URL(URL_STRING)
  fallback.search = form.toString()
  const rates = await fetchTable(fallback, 'GET').catch(() => [])
  if (!rates.length) throw new Error('Hana Bank returned no parseable rates')
  return rates
}

