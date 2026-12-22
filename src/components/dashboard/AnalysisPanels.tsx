'use client';

import { useState } from 'react';
import { dateInSeoul, type Currency, won } from './model';
import { useRequest } from './request-resource';

type Recommendation = 'BUY' | 'HOLD' | 'WAIT';
type Timing = {
  recommendation?: Recommendation;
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

type PanelProps = { currency: Currency };

function AnalysisHeading({ id, title, currency }: PanelProps & { id: string; title: string }) {
  return (
    <div className="analysis-card-heading">
      <h2 id={id}>{title}</h2>
      <span id={id + '-currency'} className="analysis-currency" translate="no">{currency}</span>
    </div>
  );
}

export function TimingPanel({ currency }: PanelProps) {
  const result = useRequest<Timing>('/api/rates/timing/' + currency);
  const data = result?.data;
  const recommendation = data?.recommendation;
  return (
    <section id="timing-section" className="timing-panel" aria-labelledby="timing-heading" aria-describedby="timing-heading-currency">
      <AnalysisHeading id="timing-heading" title="환전 타이밍 추천" currency={currency} />
      <div id="timing-result" className="timing-result" aria-live="polite">
        {!result && <div className="timing-loading">분석 중…</div>}
        {result?.error && <div className="timing-loading">분석 실패 · {result.error}</div>}
        {data && !recommendation && <div className="timing-loading">데이터 부족</div>}
        {data && recommendation && (
          <div className={'timing-badge ' + recommendation}>
            <span>{timingLabels[recommendation]}</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function TravelPanel({ currency }: PanelProps) {
  const [travelDate, setTravelDate] = useState('');
  const [query, setQuery] = useState<{ date: string; version: number }>();
  const [inputError, setInputError] = useState('');
  const path = query?.date === travelDate ? '/api/rates/travel-timing/' + currency + '?travel_date=' + encodeURIComponent(query.date) + '&analysis=' + query.version : null;
  const result = useRequest<Travel>(path);
  const data = result?.data;

  return (
    <section className="travel-planner" aria-labelledby="travel-heading" aria-describedby="travel-heading-currency">
      <AnalysisHeading id="travel-heading" title="내 여행, 최적의 환율" currency={currency} />
      <form className="travel-form" onSubmit={(event) => {
        event.preventDefault();
        if (!travelDate || travelDate < dateInSeoul(1)) {
          setInputError(travelDate ? '출발일은 내일 이후로 선택해주세요.' : '출발 날짜를 선택해주세요.');
          (event.currentTarget.elements.namedItem('travel-date') as HTMLInputElement | null)?.focus();
          return;
        }
        setInputError('');
        setQuery((previous) => ({ date: travelDate, version: (previous?.version ?? 0) + 1 }));
      }}>
        <div className="travel-input-group">
          <label className="travel-input-label" htmlFor="travel-date">출발일</label>
          <input type="date" id="travel-date" name="travel-date" autoComplete="off" value={travelDate}
            ref={(field) => { if (field) field.min = dateInSeoul(1); }}
            aria-invalid={Boolean(inputError)} aria-describedby={inputError ? 'travel-date-error' : undefined} onChange={(event) => {
            setQuery(undefined);
            setInputError('');
            setTravelDate(event.target.value);
          }} />
        </div>
        <button id="travel-analyze-btn" type="submit" disabled={Boolean(path && !result)}>환전 분석</button>
        {inputError && <p id="travel-date-error" className="field-error" role="alert">{inputError}</p>}
      </form>
      <div id="travel-result" aria-live="polite">
        {path && !result && <div className="travel-loading">분석 중…</div>}
        {result?.error && <div className="travel-loading">분석 실패 · {result.error}</div>}
        {data && !data.recommendation && <div className="travel-loading">데이터 부족</div>}
        {data?.recommendation && (
          <div className="travel-result-card">
            <div className={'travel-badge urgency-' + (data.urgency ?? 'relaxed')}>
              <span>{travelLabels[data.recommendation]}</span>
              {data.days_remaining != null && <span>D-{data.days_remaining}</span>}
            </div>
            {data.target_rate != null && <p className="travel-target">목표 환율{currency === 'JPY' && ' (100엔당)'} <strong>{won(data.target_rate)}</strong></p>}
          </div>
        )}
      </div>
    </section>
  );
}

export function ForecastPanel({ currency }: PanelProps) {
  const [version, setVersion] = useState(0);
  const [weeks, setWeeks] = useState(1);
  const path = version ? '/api/rates/forecast/' + currency + '?analysis=' + version : null;
  const result = useRequest<Forecast>(path);
  const data = result?.data;
  const horizon = data?.horizons?.find((item) => item.weeks === weeks) ?? data?.horizons?.[0];

  return (
    <section className="forecast-section" aria-labelledby="forecast-heading" aria-describedby="forecast-heading-currency">
      <AnalysisHeading id="forecast-heading" title="환율이 이 가격까지 내려갈까?" currency={currency} />
      <button id="forecast-btn" type="button" disabled={Boolean(path && !result)}
        onClick={() => setVersion((previous) => previous + 1)}>확률 보기</button>
      <div id="forecast-result" aria-live="polite">
        {path && !result && <div className="forecast-loading">확률을 계산하는 중…</div>}
        {(result?.error || data?.error) && <div className="forecast-loading">{data?.error ?? result?.error}</div>}
        {data && !data.error && horizon && (
          <div className="forecast-horizon-card">
            <div className="period-buttons" role="group" aria-label="예측 기간">
              {data.horizons.map((item) => (
                <button type="button" className={'period-btn' + (item.weeks === horizon.weeks ? ' active' : '')}
                  aria-pressed={item.weeks === horizon.weeks} key={item.weeks} onClick={() => setWeeks(item.weeks)}>
                  {item.weeks}주
                </button>
              ))}
            </div>
            <p id="forecast-explanation" className="forecast-explanation">
              앞으로 <strong>{horizon.weeks}주 안에 한 번이라도</strong> 도달할 확률
              {currency === 'JPY' && <> <span className="forecast-unit">(100엔당)</span></>}
            </p>
            <ul className="forecast-targets" aria-describedby="forecast-explanation">
              {horizon.targets.map((target) => {
                const probability = Math.max(0, Math.min(100, Math.round(target.probability * 100)));
                return (
                  <li className="target-row" key={target.rate}>
                    <span>{target.label} 이하</span>
                    <span className="target-bar-wrap" aria-hidden="true"><span className="target-bar" style={{ width: probability + '%' }} /></span>
                    <strong className="target-prob">{probability}%</strong>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
