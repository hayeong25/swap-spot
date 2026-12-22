import { afterEach, expect, test, vi } from 'vitest'
import { fetchDaily } from '../src/lib/rates/sources/koreaexim'
import { fetchHanaQuotes, parseHanaQuotes } from '../src/lib/rates/sources/hanabank'
import { checkEcos } from '../src/lib/rates/sources/ecos'

const hanaTable = [
  '<div><span><em>고시일시</em> : <strong>2026년12월21일</strong> <strong>15시08분11초</strong></span>',
  '<span><em>조회시각</em> : <strong>2026년12월22일 09시11분00초</strong></span></div>',
  '<table><thead><tr><th rowspan="3">통화</th><th colspan="4">현찰</th><th colspan="2">송금</th><th rowspan="3">매매<br>기준율</th></tr>',
  '<tr><th colspan="2">사실 때</th><th colspan="2">파실 때</th><th rowspan="2">보낼 때</th><th rowspan="2">받을 때</th></tr>',
  '<tr><th>환율</th><th>Spread</th><th>환율</th><th>Spread</th></tr></thead>',
  '<tbody><tr><td>일본 JPY (100)</td><td>941</td><td>1</td><td>899</td><td>2</td><td>920</td><td>900</td><td>910.05</td></tr>',
  '<tr><td>태국 THB</td><td>40</td><td>3</td><td>38</td><td>4</td><td>39</td><td>38</td><td>38.50</td></tr>',
  '<tr><td>중국 CNY</td><td>200</td><td>5</td><td>190</td><td>6</td><td>196</td><td>194</td><td>195</td></tr>',
  '<tr><td>미국 USD</td><td>1,450</td><td>7</td><td>1,400</td><td>8</td><td>1,435</td><td>1,415</td><td>-</td></tr></tbody></table>',
].join('')

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

test('Hana expands grouped header cells and keeps the upstream time and currency basis', () => {
  const rates = parseHanaQuotes(hanaTable, new Date('2026-12-22T00:11:01Z'))
  expect(rates.map(({ currency_code }) => currency_code)).toEqual(['JPY', 'THB', 'CNY'])
  expect(rates[0]).toMatchObject({
    rate: 910.05, cash_buy_rate: 899, cash_sell_rate: 941, tt_buy_rate: 900, tt_sell_rate: 920,
    spread: 42, rate_date: '2026-12-21', quote_at: '2026-12-21T15:08:11+09:00',
    fetched_at: '2026-12-22T00:11:01.000Z',
  })
})

test('Hana does not substitute lookup time for an unverified quote time', () => {
  const html = hanaTable.replace('고시일시', '조회기준')
  expect(parseHanaQuotes(html, new Date('2026-12-22T00:11:01Z'))[0]).toMatchObject({
    quote_at: null, rate_date: '',
  })
  expect(parseHanaQuotes('<table><tr><td>USD</td><td>1,200</td></tr></table>')).toEqual([])
})

test('Hana sends a dated latest-publication POST then falls back to GET with the same fields', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json([{ errorCode: 'OCOM14104' }]))
    .mockResolvedValueOnce(new Response(hanaTable, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
  vi.stubGlobal('fetch', fetcher)
  expect(await fetchHanaQuotes()).toHaveLength(3)
  const postOptions = fetcher.mock.calls[0][1]
  expect(postOptions.method).toBe('POST')
  expect(postOptions.body.get('pbldDvCd')).toBe('0')
  expect(postOptions.body.get('inqStrDt')).toMatch(/^\d{8}$/)
  const fallbackUrl = new URL(fetcher.mock.calls[1][0])
  expect(fallbackUrl.searchParams.get('inqStrDt')).toBe(postOptions.body.get('inqStrDt'))
})

test('Korea Exim accepts empty days and normalizes JPY without merging CNY with CNH', async () => {
  vi.stubEnv('KOREAEXIM_API_KEY', 'fixture-only')
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([
      { result: 1, cur_unit: 'JPY(100)', deal_bas_r: '1,000.15', ttb: '997', tts: '1002' },
      { result: '1', cur_unit: 'CNY', deal_bas_r: '200' },
      { result: 1, cur_unit: 'CNH', deal_bas_r: '201' },
    ]))
  vi.stubGlobal('fetch', fetcher)
  expect(await fetchDaily('2026-12-20')).toEqual([])
  const rates = await fetchDaily('2026-12-21')
  expect(rates.map(({ currency_code }) => currency_code)).toEqual(['JPY', 'CNY', 'CNH'])
  expect(rates[0]).toMatchObject({ rate: 1000.15, spread: 5, rate_date: '2026-12-21', quote_at: null })
})

test('Korea Exim reports provider error codes without leaking auth keys', async () => {
  vi.stubEnv('KOREAEXIM_API_KEY', 'fixture-only')
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json([{ result: 3 }]))
    .mockResolvedValueOnce(Response.json([{ result: '4' }]))
    .mockRejectedValueOnce(new Error('query authkey=fixture-only'))
  vi.stubGlobal('fetch', fetcher)
  await expect(fetchDaily('2026-12-21')).rejects.toThrow(/authentication/)
  await expect(fetchDaily('2026-12-21')).rejects.toThrow(/limit/)
  await expect(fetchDaily('2026-12-21')).rejects.toThrow(/^Korea Exim request failed$/)
  await expect(fetchDaily('2026-02-30')).rejects.toThrow(/Invalid/)
})

test('ECOS health validates data rather than HTTP 200 alone', async () => {
  vi.stubEnv('ECOS_API_KEY', 'fixture-only')
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ RESULT: { CODE: 'ERROR-100' } }))
    .mockResolvedValueOnce(Response.json({ StatisticSearch: { row: [{ TIME: '20261221', DATA_VALUE: '1,400.55' }] } }))
  vi.stubGlobal('fetch', fetcher)
  expect(await checkEcos()).toBe(false)
  expect(await checkEcos()).toBe(true)
})

