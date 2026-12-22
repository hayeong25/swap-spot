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
      <h2 id="timing-heading">환전 타이밍 추천 <span className="units-label">(KRW 원화 기준)</span></h2>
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
              <span className="confidence">신뢰도 {Math.round((data.confidence ?? 0) * 100)}%</span>
            </div>
            <div className="timing-details">
              <Detail kind="timing" label={currency + '/KRW 환전 판단' + (currencies[currency].unit === 100 ? ' (100엔당)' : '')} wide>{timingDescriptions[recommendation]}</Detail>
              <Detail kind="timing" label="현재 환율">{won(data.current_rate)}</Detail>
              <Detail kind="timing" label="90일 내 위치">{data.percentile_90d == null ? '—' : data.percentile_90d + '% (상위 ' + (100 - data.percentile_90d).toFixed(1) + '%)'}</Detail>
              <Detail kind="timing" label="단기 이동평균 5일">{won(data.ma_short)}</Detail>
              <Detail kind="timing" label="장기 이동평균 20일">{won(data.ma_long)}</Detail>
              <Detail kind="timing" label="시그널 분석" wide><Signals signals={data.signals} /></Detail>
            </div>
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
  const steps = [['✈', '여행지'], ['📅', '출발일'], ['💰', '최적 타이밍']];

  return (
    <section className="travel-planner" aria-labelledby="travel-heading">
      <h2 id="travel-heading">내 여행, 최적의 환율</h2>
      <div className="travel-hero">
        <div className="travel-icon-flow" aria-hidden="true">
          {steps.map(([icon, label], index) => (
            <span className="travel-step" key={label}>
              <span className="step-icon">{icon}</span><span className="step-label">{label}</span>
              {index < steps.length - 1 && <span className="travel-arrow">→</span>}
            </span>
          ))}
        </div>
      </div>
      <form className="travel-form" onSubmit={(event) => {
        event.preventDefault();
        if (!travelDate) {
          setInputError('출발 날짜를 선택해주세요.');
          return;
        }
        setInputError('');
        setQuery((previous) => ({ currency, date: travelDate, version: (previous?.version ?? 0) + 1 }));
      }}>
        <div className="travel-input-group">
          <label className="travel-input-label" htmlFor="travel-currency">✈ 어디로 가세요?</label>
          <CurrencySelect id="travel-currency" value={currency} onChange={(code) => { setQuery(undefined); onCurrency(code); }} travel />
        </div>
        <div className="travel-input-group">
          <label className="travel-input-label" htmlFor="travel-date">📅 언제 출발하세요?</label>
          <input type="date" id="travel-date" min={dateInSeoul(1)} value={travelDate} onChange={(event) => {
            setQuery(undefined);
            setInputError('');
            setTravelDate(event.target.value);
          }} />
        </div>
        <button id="travel-analyze-btn" type="submit">🔎 환전 타이밍 분석</button>
      </form>
      <div id="travel-result" aria-live="polite">
        {inputError && <div className="travel-empty">{inputError}</div>}
        {path && !result && <div className="travel-loading">분석 중...</div>}
        {result?.error && <div className="travel-loading">분석 실패 · {result.error}</div>}
        {data && !data.recommendation && <div className="travel-loading">데이터 부족</div>}
        {data?.recommendation && (
          <div className="travel-result-card">
            <div className="travel-top">
              <div className={'travel-badge urgency-' + (data.urgency ?? 'relaxed')}>
                <div className="travel-dday">D-{data.days_remaining ?? '?'}</div>
                <div className="travel-rec">{travelLabels[data.recommendation]}</div>
                <div className="travel-urgency">{data.urgency_label}</div>
              </div>
              <div className="travel-info">
                <div className="travel-message">{data.message}</div>
                <div className="travel-tip">{data.tip}</div>
              </div>
            </div>
            <div className="travel-details">
              <Detail kind="travel" label="현재 환율">{won(data.current_rate)}</Detail>
              {data.target_rate != null && <Detail kind="travel" label="목표 환율"><span className="target-rate-value">{won(data.target_rate)}</span></Detail>}
              <Detail kind="travel" label="90일 백분위">{data.percentile_90d == null ? '—' : data.percentile_90d.toFixed(1) + '%'}</Detail>
              <Detail kind="travel" label="신뢰도">{data.confidence == null ? '—' : Math.round(data.confidence * 100) + '%'}</Detail>
              <Detail kind="travel" label="시그널"><Signals signals={data.signals} /></Detail>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function ForecastPanel({ currency, onCurrency }: PanelProps) {
  const [query, setQuery] = useState<{ currency: Currency; version: number }>();
  const path = query?.currency === currency ? '/api/rates/forecast/' + currency + '?analysis=' + query.version : null;
  const result = useRequest<Forecast>(path);
  const data = result?.data;

  return (
    <section className="forecast-section" aria-labelledby="forecast-heading">
      <h2 id="forecast-heading">환율 하락 확률 예측</h2>
      <div className="forecast-controls">
        <CurrencySelect id="forecast-currency" value={currency} onChange={(code) => { setQuery(undefined); onCurrency(code); }} />
        <button id="forecast-btn" type="button" onClick={() => setQuery((previous) => ({ currency, version: (previous?.version ?? 0) + 1 }))}>확률 분석</button>
      </div>
      <div id="forecast-result" aria-live="polite">
        {path && !result && <div className="forecast-loading">시뮬레이션 실행 중...</div>}
        {(result?.error || data?.error) && <div className="forecast-loading">{data?.error ?? result?.error}</div>}
        {data && !data.error && (
          <>
            <div className="forecast-meta">
              <span>현재 환율: {won(data.current_rate)}</span>
              {data.annual_volatility_pct != null && <span>연간 변동성: {data.annual_volatility_pct}%</span>}
            </div>
            <div className="forecast-horizons">
              {data.horizons.map((horizon) => (
                <div className="forecast-horizon-card" key={horizon.weeks}>
                  <div className="horizon-header">{horizon.weeks}주 후 ({dateInSeoul().slice(5)} ~ {dateInSeoul(horizon.weeks * 7).slice(5)})</div>
                  <div className="horizon-distribution"><span className="dist-range">{won(horizon.distribution.p25)} ~ {won(horizon.distribution.p75)}</span></div>
                  <div className="horizon-targets">{horizon.targets.map((target) => {
                    const probability = Math.max(0, Math.min(100, Math.round(target.probability * 100)));
                    const color = probability >= 50 ? 'var(--green)' : probability >= 25 ? 'var(--yellow)' : 'var(--text-secondary)';
                    return (
                      <div className="target-row" key={target.rate}>
                        <span className="target-rate">{target.label} 이하</span>
                        <div className="target-bar-wrap"><div className="target-bar" style={{ width: probability + '%', background: color }} /></div>
                        <span className="target-prob" style={{ color }}>{probability}%</span>
                      </div>
                    );
                  })}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
