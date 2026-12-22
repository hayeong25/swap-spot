'use client';

import { useCallback, useState } from 'react';
import type { Chart } from 'chart.js';
import { CurrencySelect } from './CurrencySelect';
import { type Currency, won } from './model';
import { useRequest } from './request-resource';

type DailyPoint = { date: string; rate: number; source?: string };
const periods = [[7, '1주'], [30, '1개월'], [90, '3개월']] as const;

export default function HistoryChart({ currency, onCurrency }: {
  currency: Currency;
  onCurrency: (currency: Currency) => void;
}) {
  const [days, setDays] = useState<number>(7);
  const [drawError, setDrawError] = useState(false);
  const data = useRequest<{ rates: DailyPoint[] }>('/api/rates/' + currency + '?days=' + days, true);
  const rates = data?.data?.rates;
  const latest = rates?.at(-1);
  const hasDemoRates = rates?.some((point) => point.source === 'demo');

  const attachChart = useCallback((element: HTMLCanvasElement | null) => {
    if (!element || !rates?.length) return;
    let active = true;
    let chart: Chart<'line'> | undefined;

    void Promise.all([import('chart.js/auto'), import('chartjs-plugin-zoom')]).then(
      ([chartModule, zoomModule]) => {
        if (!active) return;
        const ChartConstructor = chartModule.default;
        ChartConstructor.register(zoomModule.default);
        chart = new ChartConstructor(element, {
          type: 'line',
          data: {
            labels: rates.map((point) => point.date),
            datasets: [{
              label: '일별 매매기준율',
              data: rates.map((point) => point.rate),
              borderColor: '#00d68f',
              backgroundColor: 'rgba(0, 214, 143, 0.1)',
              fill: true,
              tension: 0.3,
              pointRadius: 2,
              borderWidth: 2.5,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            scales: {
              x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#8b8fa3', maxTicksLimit: 10 } },
              y: {
                grid: { color: 'rgba(255,255,255,0.05)' },
                ticks: { color: '#8b8fa3', callback: (value) => won(Number(value)) },
                title: { display: true, text: currency === 'JPY' ? 'JPY 100엔당 원화' : currency + '/KRW (원)', color: '#8b8fa3' },
              },
            },
            plugins: {
              legend: { display: false },
              tooltip: { callbacks: { label: (context) => '일별 매매기준율: ' + won(context.parsed.y) } },
              zoom: {
                zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' },
                pan: { enabled: true, mode: 'x' },
              },
            },
          },
        });
        setDrawError(false);
      },
    ).catch(() => { if (active) setDrawError(true); });

    return () => {
      active = false;
      chart?.destroy();
    };
  }, [currency, rates]);

  const periodsLabel = periods.find(([value]) => value === days)?.[1];
  return (
    <section className="chart-section" aria-labelledby="chart-heading">
      <div className="chart-header">
        <h2 id="chart-heading">환율 추이 <span className="units-label">일별 매매기준율</span></h2>
        <div className="chart-controls">
          <CurrencySelect id="chart-currency" value={currency} onChange={onCurrency} compact />
          <div className="period-buttons" aria-label="조회 기간">
            {periods.map(([value, label]) => (
              <button key={value} type="button" data-days={value} aria-pressed={days === value} className={'period-btn' + (days === value ? ' active' : '')} onClick={() => setDays(value)}>{label}</button>
            ))}
          </div>
        </div>
      </div>
      <div role="status" className="chart-status">
        {!data && '일별 이력을 불러오는 중입니다.'}
        {data?.error && '일별 이력을 불러오지 못했습니다.'}
        {rates?.length === 0 && '선택한 기간의 관측값이 없습니다.'}
        {latest && <>최근 기준일 {latest.date} · {won(latest.rate)}</>}
        {hasDemoRates && ' · 데모 이력 포함'}
        {drawError && ' 차트를 표시하지 못했습니다.'}
      </div>
      {rates && rates.length > 0 && (
        <div className="chart-container">
          <canvas id="rateChart" ref={attachChart} role="img" aria-label={currency + ' ' + periodsLabel + ' 일별 매매기준율 추이'} />
        </div>
      )}
      {rates && rates.length > 0 && (
        <details className="chart-values">
          <summary>일별 값 보기</summary>
          <table>
            <thead><tr><th scope="col">기준일</th><th scope="col">매매기준율{currency === 'JPY' ? ' (100엔당)' : ''}</th></tr></thead>
            <tbody>{rates.map((point) => <tr key={point.date}><td>{point.date}</td><td>{won(point.rate)}</td></tr>)}</tbody>
          </table>
        </details>
      )}
    </section>
  );
}
