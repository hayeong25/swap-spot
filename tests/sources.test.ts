import { afterEach, expect, test, vi } from 'vitest'
import { fetchDaily } from '../src/lib/rates/sources/koreaexim'
import { checkEcos } from '../src/lib/rates/sources/ecos'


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

