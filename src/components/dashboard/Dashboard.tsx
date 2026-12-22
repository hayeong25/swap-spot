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
  const [currency, setCurrency] = useState<Currency>('USD');

  return (
    <>
      <a className="skip-link" href="#dashboard">본문으로 건너뛰기</a>
      <header className="site-header">
        <div className="header-content">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">⇄</span>
            <h1 translate="no">Swap Spot</h1>
          </div>
        </div>
      </header>
      <main id="dashboard" tabIndex={-1}>
        <div id="market" className="market-workspace">
          <LatestRates quotes={quotes} error={error} selectedCurrency={currency} onCurrency={setCurrency} />
          <HistoryChart currency={currency} onCurrency={setCurrency} />
        </div>
        <div id="analysis" className="analysis-workspace">
          <TimingPanel currency={currency} />
          <div className="analysis-actions">
            <TravelPanel currency={currency} />
            <ForecastPanel key={currency} currency={currency} />
          </div>
        </div>
      </main>
    </>
  );
}
