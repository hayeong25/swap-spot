import { currencies, currencyCodes, type Currency, type LatestQuote, won } from './model';

const timingLabels = { BUY: '적기', HOLD: '관망', WAIT: '대기' };

function quoteFlag(quote?: LatestQuote) {
  if (quote?.source === 'demo') return '데모';
  if (quote?.quality === 'delayed') return '지연';
  if (quote?.quality === 'unverified') return '미확인';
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
        <h2 id="rates-heading">통화별 환율</h2>
        <div className="rates-context units-label">
          <span>원화 기준</span>
          <span className="rate-timing-heading">환전 판단</span>
        </div>
      </div>
      {error && <p role="status" className="rates-error">{error}{quotes?.length ? ' · 이전 환율 표시 중' : ''}</p>}
      {loading && <p role="status" className="visually-hidden">최신 환율을 불러오는 중…</p>}
      <ul id="rate-cards" className="rate-list" aria-label="통화 목록" aria-busy={loading}>
        {currencyCodes.map((code) => {
          const quote = byCurrency.get(code);
          const selected = selectedCurrency === code;
          const flag = quoteFlag(quote);
          const timing = quote?.timing_recommendation;
          return (
            <li className={selected ? 'rate-row selected-rate' : 'rate-row'} key={code}>
              <button
                type="button"
                className="currency-button"
                onClick={() => onCurrency(code)}
                aria-label={code + ' ' + currencies[code].name + ' 선택'}
                aria-describedby={'rate-' + code + (currencies[code].unit === 100 ? ' yen-unit' : '')}
                aria-pressed={selected}
              >
                <span className="rate-identity">
                  <span className="currency-code" translate="no">{code}</span>
                  <span className="currency-name">{currencies[code].name}</span>
                  {currencies[code].unit === 100 && <span id="yen-unit" className="currency-unit">100엔당</span>}
                </span>
                <span className="rate-value-cell" id={'rate-' + code}>
                  <span className="rate-amount">
                    {flag && <small className="quote-flag">{flag}</small>}
                    <strong>{won(quote?.rate)}</strong>
                  </span>
                  <span className={timing ? 'rate-timing ' + timing : 'rate-timing'}>
                    <span className="visually-hidden">환전 판단 {timing ? '' : '데이터 부족'}</span>
                    <span aria-hidden={!timing}>{timing ? timingLabels[timing] : '—'}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
