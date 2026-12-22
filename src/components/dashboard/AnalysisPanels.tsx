'use client';

import { useState } from 'react';
import { CurrencySelect } from './CurrencySelect';
import { dateInSeoul, type Currency, won } from './model';
import { useRequest } from './request-resource';

type Recommendation = 'BUY' | 'HOLD' | 'WAIT';
type Timing = {
  recommendation?: Recommendation;
  confidence?: number;
};
type Travel = {
  recommendation?: Recommendation;
  days_remaining?: number;
  urgency?: 'immediate' | 'urgent' | 'caution' | 'relaxed';
  target_rate?: number | null;
};
type Forecast = {
  error?: string;
  horizons: {
    weeks: number;
    targets: { rate: number; probability: number; label: string }[];
  }[];
};

const timingLabels = { BUY: '매수 적기', HOLD: '관망', WAIT: '대기' };
const travelLabels = { BUY: '지금 환전', HOLD: '조금 더 관망', WAIT: '하락 대기' };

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
          <div className={'timing-badge ' + recommendation}>
            <span>{timingLabels[recommendation]}</span>
            {data.confidence != null && <span className="confidence">신뢰도 {Math.round(data.confidence * 100)}%</span>}
          </div>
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
          </div>
        )}
      </div>
    </section>
  );
}
