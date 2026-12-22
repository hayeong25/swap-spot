import { Fragment } from 'react';
import { currencies, currencyCodes, type Currency, type LatestQuote, seoulTime, won } from './model';

const sourceNames: Record<string, string> = {
  hanabank: '하나은행', koreaexim: '수출입은행', ecos: '한국은행 ECOS', demo: '데모',
};

function quoteDetails(quote?: LatestQuote) {
  if (!quote) return '조회 가능한 환율 없음';
  const source = sourceNames[quote.source] || quote.source;
  if (quote.quality === 'daily') return source + ' · 일별 ' + (quote.rate_date || '');
  if (quote.quality === 'delayed') return source + ' · 지연 · 수집 ' + seoulTime(quote.updated_at);
  return source + (quote.quote_at ? ' · 고시 ' + seoulTime(quote.quote_at) : ' · 고시 시각 미확인') + ' · 수집 ' + seoulTime(quote.updated_at);
}

export default function LatestRates({ quotes, error, onCurrency }: {
  quotes?: LatestQuote[];
  error?: string;
  onCurrency: (code: Currency) => void;
}) {
  const byCurrency = new Map(quotes?.map((quote) => [quote.currency_code, quote]));
  const left = currencyCodes.slice(0, 6);
  const right = currencyCodes.slice(6);

  const renderCells = (code?: Currency) => code ? (
    <Fragment>
      <td className="currency-code"><button type="button" className="currency-button" onClick={() => onCurrency(code)} aria-label={code + ' ' + currencies[code].name + ' 선택'}>{code}</button></td>
      <td className="currency-name-cell cell-clickable" onClick={() => onCurrency(code)}>{currencies[code].name}{currencies[code].unit === 100 && ' (100엔)'}</td>
      <td className="rate-value-cell col-right cell-clickable" onClick={() => onCurrency(code)}>
        {won(byCurrency.get(code)?.rate)}
        <small className="quote-source">{quoteDetails(byCurrency.get(code))}</small>
      </td>
    </Fragment>
  ) : <Fragment><td /><td /><td /></Fragment>;

  return (
    <Fragment>
      <section className="rate-table-wrap" aria-label="최신 환율 카드">
        {error && <p role="status" className="chart-status">{error} 표시된 환율은 이전 조회값일 수 있습니다.</p>}
        <table className="rate-table" aria-label="주요 통화 최신 매매기준율">
          <thead><tr>
            <th scope="col">통화</th><th scope="col">통화명</th><th scope="col" className="col-right">최신 매매기준율</th>
            <td className="col-divider" />
            <th scope="col" className="desktop-rate">통화</th><th scope="col" className="desktop-rate">통화명</th><th scope="col" className="desktop-rate col-right">최신 매매기준율</th>
          </tr></thead>
          <tbody id="rate-cards">
            {left.map((code, index) => <tr className="rate-row paired-rate" key={code}>{renderCells(code)}<td className="col-divider" />{renderCells(right[index])}</tr>)}
            {right.map((code) => <tr className="rate-row mobile-rate" key={code}>{renderCells(code)}</tr>)}
          </tbody>
        </table>
      </section>
    </Fragment>
  );
}
