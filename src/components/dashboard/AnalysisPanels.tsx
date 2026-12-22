'use client';

import { useState, type ReactNode } from 'react';
import { CurrencySelect } from './CurrencySelect';
import { currencies, dateInSeoul, type Currency, won } from './model';
import { useRequest } from './request-resource';

type Recommendation = 'BUY' | 'HOLD' | 'WAIT';
type Timing = {
  recommendation?: Recommendation;
  confidence?: number;
  current_rate?: number;
  percentile_90d?: number | null;
  ma_short?: number;
  ma_long?: number;
  signals?: Record<string, Recommendation>;
};
type Travel = Timing & {
  days_remaining?: number;
  urgency?: 'immediate' | 'urgent' | 'caution' | 'relaxed';
  urgency_label?: string;
  message?: string;
  tip?: string;
  target_rate?: number | null;
};
type Forecast = {
  error?: string;
  current_rate?: number;
  annual_volatility_pct?: number;
  horizons: {
    weeks: number;
    distribution: { p25: number; p75: number };
    targets: { rate: number; probability: number; label: string }[];
  }[];
};

const timingLabels = { BUY: '매수 적기', HOLD: '관망', WAIT: '대기' };
const timingDescriptions = {
  BUY: '복합 분석 결과 지금 환전이 유리한 시점입니다. 환율이 낮거나 추가 상승 전에 환전을 고려하세요.',
  HOLD: '환율이 평균 수준입니다. 급하지 않다면 추이를 지켜보세요.',
  WAIT: '현재 환율이 최근 대비 높은 수준입니다. 하락을 기다려보는 것을 추천합니다.',
};
const travelLabels = { BUY: '지금 환전', HOLD: '조금 더 관망', WAIT: '하락 대기' };
const signalNames: Record<string, string> = { moving_average: '이동평균', percentile: '백분위', bollinger: '볼린저' };

function Signals({ signals }: { signals?: Timing['signals'] }) {
  if (!signals) return '—';
  return Object.entries(signals).map(([key, signal]) => (
    <span className={'signal-tag ' + signal} key={key}>{signalNames[key] || key}: {timingLabels[signal] || signal}</span>
  ));
}

function Detail({ label, children, kind, wide = false }: {
  label: string;
  children: ReactNode;
  kind: 'timing' | 'travel';
  wide?: boolean;
}) {
  return (
    <div className={kind + '-detail-item' + (wide ? ' detail-wide' : '')}>
      <div className="label">{label}</div>
      <div className="value">{children}</div>
    </div>
  );
}

type PanelProps = { currency: Currency; onCurrency: (currency: Currency) => void };

export function TimingPanel({ currency, onCurrency }: PanelProps) {
  const result = useRequest<Timing>('/api/rates/timing/' + currency);
  const data = result?.data;
  const recommendation = data?.recommendation;
  return (
    <section id="timing-section" className="timing-panel" aria-labelledby="timing-heading">
      <h2 id="timing-heading">환전 타이밍 추천</h2>
      <div className="currency-selector">
        <CurrencySelect id="timing-currency" value={currency} onChange={onCurrency} />
      </div>
      <div id="timing-result" className="timing-result" aria-live="polite">
        {!result && <div className="timing-loading">분석 중...</div>}
        {result?.error && <div className="timing-loading">분석 실패 · {result.error}</div>}
        {data && !recommendation && <div className="timing-loading">데이터 부족</div>}
        {data && recommendation && (
          <>
            <div className={'timing-badge ' + recommendation}>
              <span>{timingLabels[recommendation]}</span>
              {data.confidence != null && <span className="confidence">신뢰도 {Math.round(data.confidence * 100)}%</span>}
            </div>
            <details className="analysis-details">
              <summary>분석 근거</summary>
              <div className="timing-details">
                <Detail kind="timing" label={currency + '/KRW' + (currencies[currency].unit === 100 ? ' (100엔당)' : '')} wide>{timingDescriptions[recommendation]}</Detail>
                <Detail kind="timing" label="현재 환율">{won(data.current_rate)}</Detail>
                <Detail kind="timing" label="90일 내 위치">{data.percentile_90d == null ? '—' : data.percentile_90d + '% (상위 ' + (100 - data.percentile_90d).toFixed(1) + '%)'}</Detail>
                <Detail kind="timing" label="단기 이동평균 5일">{won(data.ma_short)}</Detail>
                <Detail kind="timing" label="장기 이동평균 20일">{won(data.ma_long)}</Detail>
                <Detail kind="timing" label="시그널 분석" wide><Signals signals={data.signals} /></Detail>
              </div>
            </details>
          </>
        )}
      </div>
    </section>
  );
}

export function TravelPanel({ currency, onCurrency }: PanelProps) {
  const [travelDate, setTravelDate] = useState('');
  const [query, setQuery] = useState<{ currency: Currency; date: string; version: number }>();
  const [inputError, setInputError] = useState('');
  const queryMatches = query && query.currency === currency && query.date === travelDate;
  const path = queryMatches ? '/api/rates/travel-timing/' + currency + '?travel_date=' + encodeURIComponent(travelDate) + '&analysis=' + query.version : null;
  const result = useRequest<Travel>(path);
  const data = result?.data;

  return (
    <section className="travel-planner" aria-labelledby="travel-heading">
      <h2 id="travel-heading">내 여행, 최적의 환율</h2>
      <form className="travel-form" onSubmit={(event) => {
        event.preventDefault();
        if (!travelDate || travelDate < dateInSeoul(1)) {
          setInputError(travelDate ? '출발일은 내일 이후로 선택해주세요.' : '출발 날짜를 선택해주세요.');
          (event.currentTarget.elements.namedItem('travel-date') as HTMLInputElement | null)?.focus();
          return;
        }
        setInputError('');
        setQuery((previous) => ({ currency, date: travelDate, version: (previous?.version ?? 0) + 1 }));
      }}>
        <div className="travel-input-group">
          <label className="travel-input-label" htmlFor="travel-currency">여행지</label>
          <CurrencySelect id="travel-currency" value={currency} onChange={(code) => { setQuery(undefined); onCurrency(code); }} travel />
        </div>
        <div className="travel-input-group">
          <label className="travel-input-label" htmlFor="travel-date">출발일</label>
          <input type="date" id="travel-date" name="travel-date" value={travelDate}
            ref={(field) => { if (field) field.min = dateInSeoul(1); }}
            aria-invalid={Boolean(inputError)} aria-describedby={inputError ? 'travel-date-error' : undefined} onChange={(event) => {
            setQuery(undefined);
            setInputError('');
            setTravelDate(event.target.value);
          }} />
          {inputError && <p id="travel-date-error" className="field-error" role="alert">{inputError}</p>}
        </div>
        <button id="travel-analyze-btn" type="submit" disabled={Boolean(path && !result)}>환전 타이밍 분석</button>
      </form>
      <div id="travel-result" aria-live="polite">
        {path && !result && <div className="travel-loading">분석 중...</div>}
        {result?.error && <div className="travel-loading">분석 실패 · {result.error}</div>}
        {data && !data.recommendation && <div className="travel-loading">데이터 부족</div>}
        {data?.recommendation && (
          <div className="travel-result-card">
            <div className={'travel-badge urgency-' + (data.urgency ?? 'relaxed')}>
              <span>{travelLabels[data.recommendation]}</span>
              {data.days_remaining != null && <span>D-{data.days_remaining}</span>}
            </div>
            {data.target_rate != null && <p className="travel-target">목표 환율 <strong>{won(data.target_rate)}</strong></p>}
            <details className="analysis-details">
              <summary>추천 근거</summary>
              <div className="travel-info">
                {data.urgency_label && <strong>{data.urgency_label}</strong>}
                <div className="travel-message">{data.message}</div>
                <div className="travel-tip">{data.tip}</div>
              </div>
              <div className="travel-details">
                <Detail kind="travel" label="현재 환율">{won(data.current_rate)}</Detail>
                <Detail kind="travel" label="90일 백분위">{data.percentile_90d == null ? '—' : data.percentile_90d.toFixed(1) + '%'}</Detail>
                <Detail kind="travel" label="신뢰도">{data.confidence == null ? '—' : Math.round(data.confidence * 100) + '%'}</Detail>
                <Detail kind="travel" label="시그널"><Signals signals={data.signals} /></Detail>
              </div>
            </details>
          </div>
        )}
      </div>
    </section>
  );
}

export function ForecastPanel({ currency, onCurrency }: PanelProps) {
  const [query, setQuery] = useState<{ currency: Currency; version: number }>();
  const [weeks, setWeeks] = useState(1);
  const path = query?.currency === currency ? '/api/rates/forecast/' + currency + '?analysis=' + query.version : null;
  const result = useRequest<Forecast>(path);
  const data = result?.data;
  const horizon = data?.horizons?.find((item) => item.weeks === weeks) ?? data?.horizons?.[0];

  return (
    <section className="forecast-section" aria-labelledby="forecast-heading">
      <h2 id="forecast-heading">환율 하락 확률 예측</h2>
      <div className="forecast-controls">
        <CurrencySelect id="forecast-currency" value={currency} onChange={(code) => { setQuery(undefined); onCurrency(code); }} />
        <button id="forecast-btn" type="button" disabled={Boolean(path && !result)}
          onClick={() => setQuery((previous) => ({ currency, version: (previous?.version ?? 0) + 1 }))}>확률 분석</button>
      </div>
      <div id="forecast-result" aria-live="polite">
        {path && !result && <div className="forecast-loading">시뮬레이션 실행 중...</div>}
        {(result?.error || data?.error) && <div className="forecast-loading">{data?.error ?? result?.error}</div>}
        {data && !data.error && horizon && (
          <div className="forecast-horizon-card">
            <div className="forecast-meta">
              <p>목표 환율 이하 도달 확률</p>
              <div className="period-buttons" role="group" aria-label="예측 기간">
                {data.horizons.map((item) => (
                  <button type="button" className={'period-btn' + (item.weeks === horizon.weeks ? ' active' : '')}
                    aria-pressed={item.weeks === horizon.weeks} key={item.weeks} onClick={() => setWeeks(item.weeks)}>
                    {item.weeks}주
                  </button>
                ))}
              </div>
            </div>
            {horizon.targets.map((target) => {
              const probability = Math.max(0, Math.min(100, Math.round(target.probability * 100)));
              return (
                <div className="target-row" key={target.rate}>
                  <span>{target.label}</span>
                  <div className="target-bar-wrap" aria-hidden="true"><div className="target-bar" style={{ width: probability + '%' }} /></div>
                  <strong className="target-prob">{probability}%</strong>
                </div>
              );
            })}
            <details className="analysis-details">
              <summary>예측 범위와 지표</summary>
              <ul className="forecast-stats">
                <li>예측 기간 {dateInSeoul().slice(5)} ~ {dateInSeoul(horizon.weeks * 7).slice(5)}</li>
                <li>예측 범위 (중앙 50%) {won(horizon.distribution.p25)} ~ {won(horizon.distribution.p75)}</li>
                <li>현재 환율 {won(data.current_rate)}</li>
                {data.annual_volatility_pct != null && <li>연간 변동성 {data.annual_volatility_pct}%</li>}
              </ul>
            </details>
          </div>
        )}
      </div>
    </section>
  );
}
