'use client';

import { useState } from 'react';
import { ForecastPanel, TimingPanel, TravelPanel } from './AnalysisPanels';
import Alerts from './Alerts';
import HistoryChart from './HistoryChart';
import LatestRates from './LatestRates';
import { type Currency, type LatestQuote } from './model';
import { createRequestResource, useRequestSnapshot } from './request-resource';

export default function Dashboard() {
  const [quoteResource] = useState(() => createRequestResource<LatestQuote[]>('/api/rates/latest', { visibleInterval: 120_000 }));
  const latest = useRequestSnapshot(quoteResource);
  const quotes = latest?.data;
  const error = latest?.error;
  const [timing, setTiming] = useState<Currency>('USD');
  const [travel, setTravel] = useState<Currency>('JPY');
  const [forecast, setForecast] = useState<Currency>('USD');
  const [chart, setChart] = useState<Currency>('USD');
  const [alert, setAlert] = useState<Currency>('USD');
  const selectCurrency = (currency: Currency) => {
    setTiming(currency);
    setTravel(currency);
    setForecast(currency);
    setChart(currency);
    setAlert(currency);
  };

  return (
    <>
      <header>
        <div className="header-content">
          <h1>Swap Spot</h1>
          <p className="subtitle">실시간 환율 모니터 &amp; 환전 타이밍 추천</p>
          <div id="status-indicator" role="status">
            <span className={'dot ' + (error ? 'disconnected' : quotes ? 'connected' : '')} />
            <span id="connection-status">{error ? '최근 조회 실패' : quotes ? '화면 표시 중 2분마다 갱신' : '최신 환율 조회 중'}</span>
          </div>
        </div>
      </header>
      <main>
        <LatestRates quotes={quotes} error={error} onCurrency={selectCurrency} />
        <TimingPanel currency={timing} onCurrency={setTiming} />
        <TravelPanel key={travel} currency={travel} onCurrency={setTravel} />
        <ForecastPanel key={forecast} currency={forecast} onCurrency={setForecast} />
        <HistoryChart currency={chart} onCurrency={setChart} />
        <Alerts currency={alert} onCurrency={setAlert} quotes={quoteResource} />
        <footer className="disclaimer">
          <p>본 서비스의 환전 타이밍 추천은 통계적 분석 도구입니다. 환율은 다양한 거시경제적 요인에 의해 변동되며, 과거 데이터가 미래 결과를 보장하지 않습니다.</p>
        </footer>
      </main>
    </>
  );
}
