import { currencies, currencyCodes, type Currency, type LatestQuote, seoulTime, won } from './model';

const sourceNames: Record<string, string> = {
  hanabank: '하나은행', koreaexim: '수출입은행', ecos: '한국은행 ECOS', demo: '데모',
};

function quoteDetails(quote?: LatestQuote) {
  if (!quote) return '환율 없음';
  const source = sourceNames[quote.source] || quote.source;
  if (quote.quality === 'daily') return source + ' 일별 · ' + quote.rate_date;
  if (quote.quality === 'delayed') return source + ' 지연 · ' + seoulTime(quote.updated_at);
  return quote.quote_at
    ? source + ' · ' + seoulTime(quote.quote_at)
    : source + ' · 고시 시각 미확인';
}

export default function LatestRates({ quotes, error, selectedCurrency, onCurrency }: {
  quotes?: LatestQuote[];
  error?: string;
  selectedCurrency: Currency;
  onCurrency: (code: Currency) => void;
}) {
  const byCurrency = new Map(quotes?.map((quote) => [quote.currency_code, quote]));
  const loading = !quotes && !error;

  return (
    <section className="rate-table-wrap" aria-labelledby="rates-heading">
      <div className="rates-header">
        <h2 id="rates-heading">최신 환율 카드</h2>
        <span className="units-label">원화 기준</span>
      </div>
      {error && <p role="status" className="rates-error">{error} 표시된 환율은 이전 조회값일 수 있습니다.</p>}
      {loading && <p role="status" className="visually-hidden">최신 환율을 불러오는 중…</p>}
      <table className="rate-table" aria-label="주요 통화 최신 매매기준율" aria-busy={loading}>
        <thead><tr><th scope="col">통화</th><th scope="col">매매기준율</th></tr></thead>
        <tbody id="rate-cards">
          {currencyCodes.map((code) => {
            const quote = byCurrency.get(code);
            const selected = selectedCurrency === code;
            return (
              <tr className={selected ? 'rate-row selected-rate' : 'rate-row'} key={code}>
                <th scope="row">
                  <button
                    type="button"
                    className="currency-button"
                    onClick={() => onCurrency(code)}
                    aria-label={code + ' ' + currencies[code].name + ' 선택'}
                    aria-pressed={selected}
                    title={quote?.updated_at ? '수집 ' + seoulTime(quote.updated_at) : undefined}
                  >
                    <span className="currency-code" translate="no">{code}</span>
                    <span className="currency-name">{currencies[code].name}{currencies[code].unit === 100 && ' (100엔)'}</span>
                  </button>
                </th>
                <td className="rate-value-cell">
                  <strong>{won(quote?.rate)}</strong>
                  <small className="quote-source">
                    {loading ? <span className="quote-placeholder" aria-hidden="true" /> : quoteDetails(quote)}
                  </small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
