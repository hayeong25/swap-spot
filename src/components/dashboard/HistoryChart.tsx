'use client';

import { useCallback, useRef, useState } from 'react';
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
  const chartInstance = useRef<Chart<'line'> | null>(null);

  const attachChart = useCallback((element: HTMLCanvasElement | null) => {
    if (!element || !rates?.length) return;
    let active = true;
    let chart: Chart<'line'> | undefined;

    const fontFamily = getComputedStyle(element).fontFamily;
    const fontReady = document.fonts.load('12px ' + fontFamily, '0123456789.,-원일별 매매기준율').catch(() => []);
    void Promise.all([import('chart.js/auto'), import('chartjs-plugin-zoom'), fontReady]).then(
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
              borderColor: '#6be0c4',
              backgroundColor: 'rgba(91, 215, 186, 0.12)',
              fill: true,
              pointRadius: rates.length > 20 ? 0 : 3,
              pointHoverRadius: 5,
              borderWidth: 2.5,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 260 },
            interaction: { intersect: false, mode: 'index' },
            scales: {
              x: {
                grid: { display: false },
                border: { color: '#38516b' },
                ticks: {
                  color: '#a4b7cc',
                  font: { family: fontFamily },
                  maxTicksLimit: 8,
                  maxRotation: 0,
                  autoSkipPadding: 12,
                  callback(value) { return this.getLabelForValue(Number(value)).slice(5); },
                },
              },
              y: {
                grid: { color: '#30445a', drawTicks: false },
                border: { display: false },
                ticks: { color: '#b7c7da', font: { family: fontFamily }, maxTicksLimit: 6, padding: 9, callback: (value) => won(Number(value)) },
              },
            },
            plugins: {
              legend: { display: false },
              tooltip: {
                titleFont: { family: fontFamily },
                bodyFont: { family: fontFamily },
                callbacks: { label: (context) => '일별 매매기준율: ' + won(context.parsed.y) },
              },
              zoom: {
                zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' },
                pan: { enabled: true, mode: 'x' },
              },
            },
          },
        });
        chartInstance.current = chart;
        setDrawError(false);
      },
    ).catch(() => { if (active) setDrawError(true); });

    return () => {
      active = false;
      if (chartInstance.current === chart) chartInstance.current = null;
      chart?.destroy();
    };
  }, [rates]);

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
      <div className="chart-stage">
        <div role="status" className="chart-status">
          {latest && (
            <>
              <strong className="chart-rate">{won(latest.rate)}</strong>
              <span>최근 기준일 {latest.date}{currency === 'JPY' && ' · 100엔당'}</span>
            </>
          )}
          {hasDemoRates && <span className="chart-demo">데모 이력 포함</span>}
          {!data && '일별 이력을 불러오는 중입니다.'}
          {data?.error && '일별 이력을 불러오지 못했습니다.'}
          {rates?.length === 0 && '선택한 기간의 관측값이 없습니다.'}
          {drawError && '차트를 표시하지 못했습니다.'}
        </div>
        {rates && rates.length > 0 && (
          <div className="chart-container">
            <canvas id="rateChart" ref={attachChart} role="img" aria-label={currency + ' ' + periodsLabel + ' 일별 매매기준율 추이'} />
          </div>
        )}
      </div>
      {rates && rates.length > 0 && (
        <div className="chart-tools">
          <details className="chart-values">
            <summary>일별 값 보기</summary>
            <table>
              <thead><tr><th scope="col">기준일</th><th scope="col">매매기준율{currency === 'JPY' ? ' (100엔당)' : ''}</th></tr></thead>
              <tbody>{rates.map((point) => <tr key={point.date}><td>{point.date}</td><td>{won(point.rate)}</td></tr>)}</tbody>
            </table>
          </details>
          <details className="chart-navigation">
            <summary>차트 도구</summary>
            <div className="zoom-controls" role="group" aria-label="차트 탐색 도구">
              <button type="button" aria-label="차트 왼쪽으로 이동" onClick={() => chartInstance.current?.pan({ x: 80, y: 0 })}>‹</button>
              <button type="button" aria-label="차트 오른쪽으로 이동" onClick={() => chartInstance.current?.pan({ x: -80, y: 0 })}>›</button>
              <button type="button" aria-label="차트 축소" onClick={() => chartInstance.current?.zoom({ x: 0.8, y: 1 })}>−</button>
              <button type="button" aria-label="차트 확대" onClick={() => chartInstance.current?.zoom({ x: 1.2, y: 1 })}>+</button>
              <button type="button" onClick={() => chartInstance.current?.resetZoom('none')}>초기화</button>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
