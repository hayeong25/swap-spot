'use client';

import Image from 'next/image';
import { useState } from 'react';
import { ForecastPanel, TravelPanel } from './AnalysisPanels';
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
            <Image className="brand-mark" src="/swap-spot.png" alt="" width={36} height={36} unoptimized />
            <h1 translate="no">Swap Spot</h1>
          </div>
        </div>
      </header>
      <main id="dashboard" className="dashboard-workspace" tabIndex={-1}>
        <LatestRates quotes={quotes} error={error} selectedCurrency={currency} onCurrency={setCurrency} />
        <div className="dashboard-content">
          <HistoryChart currency={currency} onCurrency={setCurrency} />
          <div id="analysis" className="analysis-workspace">
            <TravelPanel currency={currency} />
            <ForecastPanel key={currency} currency={currency} />
          </div>
        </div>
      </main>
    </>
  );
}
