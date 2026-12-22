'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { createAlertMonitor, jsonPost } from './alert-monitor';
import type { RequestResource } from './request-resource';
import { CurrencySelect } from './CurrencySelect';
import { currencies, getJson, HttpError, type Currency, type LatestQuote, won } from './model';

const conditions = {
  below: '이하일 때',
  above: '이상일 때',
  percent_change: '변동률(%)',
};
type Condition = keyof typeof conditions;

export default function Alerts({ currency, onCurrency, quotes }: {
  currency: Currency;
  onCurrency: (currency: Currency) => void;
  quotes: RequestResource<LatestQuote[]>;
}) {
  const monitor = useMemo(() => createAlertMonitor(quotes), [quotes]);
  const { alerts, message, signedIn } = useSyncExternalStore(monitor.subscribe, monitor.getSnapshot, monitor.getServerSnapshot);
  const { reload, setMessage } = monitor;
  const [token, setToken] = useState('');
  const [condition, setCondition] = useState<Condition>('below');
  const [threshold, setThreshold] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    try {
      await getJson('/api/alerts/session', jsonPost({ token }));
      setToken('');
      setMessage('');
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '알림 설정을 열지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function addAlert() {
    const value = Number(threshold);
    if (!Number.isFinite(value) || value <= 0) {
      setMessage('유효한 임계값을 입력해주세요.');
      return;
    }

    setBusy(true);
    try {
      await getJson('/api/alerts/', jsonPost({ currency_code: currency, condition, threshold: value }));
      setThreshold('');
      setMessage('알림이 추가되었습니다.');
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '알림을 추가하지 못했습니다.');
      if (error instanceof HttpError && error.status === 401) await reload();
    } finally {
      setBusy(false);
    }
  }

  async function deleteAlert(id: number) {
    setBusy(true);
    try {
      await getJson('/api/alerts/' + id, { method: 'DELETE' });
      setMessage('알림이 삭제되었습니다.');
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '알림을 삭제하지 못했습니다.');
      if (error instanceof HttpError && (error.status === 401 || error.status === 404)) await reload();
    } finally {
      setBusy(false);
    }
  }

  async function enableNotifications() {
    if (typeof Notification === 'undefined') {
      setMessage('이 브라우저에서는 화면 내 알림을 사용합니다.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setMessage(permission === 'granted' ? '브라우저 알림을 사용할 수 있습니다.' : '화면 내 알림을 사용합니다.');
    } catch {
      setMessage('화면 내 알림을 사용합니다.');
    }
  }

  return (
    <section className="alert-section" aria-labelledby="alert-heading">
      <h2 id="alert-heading">환율 알림 설정 <span className="units-label">(KRW 원화 기준)</span></h2>
      {signedIn === undefined && <p className="chart-status">알림 설정 확인 중</p>}
      {signedIn === false && (
        <form className="alert-form" onSubmit={(event) => { event.preventDefault(); void signIn(); }}>
          <label className="units-label" htmlFor="alert-owner-token">알림 관리 토큰</label>
          <input id="alert-owner-token" type="password" autoComplete="current-password" required value={token} onChange={(event) => setToken(event.target.value)} />
          <button type="submit" disabled={busy}>알림 설정 열기</button>
        </form>
      )}
      {signedIn && (
        <>
          <form className="alert-form" onSubmit={(event) => { event.preventDefault(); void addAlert(); }}>
            <CurrencySelect id="alert-currency" value={currency} onChange={onCurrency} compact />
            <select id="alert-condition" aria-label="알림 조건" value={condition} onChange={(event) => setCondition(event.target.value as Condition)}>
              {Object.entries(conditions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <input id="alert-threshold" type="number" min="0" step="any" required aria-label="알림 임계값" placeholder={condition === 'percent_change' ? '변동률 (%)' : '목표 환율 (원)' + (currencies[currency].unit === 100 ? ' (100엔당)' : '')} value={threshold} onChange={(event) => setThreshold(event.target.value)} />
            <button type="submit" id="add-alert-btn" disabled={busy}>알림 추가</button>
            <button type="button" onClick={() => void enableNotifications()}>브라우저 알림 허용</button>
          </form>
          <div id="alert-list" className="alert-list">
            {alerts?.length === 0 && <p className="chart-status">설정된 알림 없음</p>}
            {alerts?.map((alert) => (
              <div className="alert-item" key={alert.id}>
                <span className="alert-info">{alert.currency_code}/KRW {alert.condition === 'percent_change' ? alert.threshold + '%' : won(alert.threshold)} {conditions[alert.condition]}</span>
                <button className="delete-btn" type="button" aria-label={alert.currency_code + ' 알림 삭제'} disabled={busy} onClick={() => void deleteAlert(alert.id)}>×</button>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="chart-status" role="status">{message}</p>
    </section>
  );
}
