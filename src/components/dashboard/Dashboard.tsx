'use client';

import { useState } from 'react';
import { ForecastPanel, TimingPanel, TravelPanel } from './AnalysisPanels';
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
  const selectCurrency = (currency: Currency) => {
    setTiming(currency);
    setTravel(currency);
    setForecast(currency);
    setChart(currency);
  };

  return (
    <>
      <a className="skip-link" href="#dashboard">본문으로 건너뛰기</a>
      <header className="site-header">
        <div className="header-content">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">⇄</span>
            <h1 translate="no">Swap Spot</h1>
          </div>
          <nav className="site-nav" aria-label="대시보드 바로가기">
            <a href="#chart-heading">차트</a>
            <a href="#analysis">분석</a>
          </nav>
        </div>
      </header>
      <main id="dashboard" tabIndex={-1}>
        <div id="market" className="market-workspace">
          <LatestRates quotes={quotes} error={error} selectedCurrency={chart} onCurrency={selectCurrency} />
          <HistoryChart currency={chart} onCurrency={setChart} />
        </div>
        <div id="analysis" className="analysis-workspace">
          <TimingPanel currency={timing} onCurrency={setTiming} />
          <div className="analysis-actions">
            <TravelPanel key={travel} currency={travel} onCurrency={setTravel} />
            <ForecastPanel key={forecast} currency={forecast} onCurrency={setForecast} />
          </div>
        </div>
        <footer className="disclaimer">
          <p>과거 환율을 바탕으로 한 참고 정보입니다.</p>
        </footer>
      </main>
    </>
  );
}
