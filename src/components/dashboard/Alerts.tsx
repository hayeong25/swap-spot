'use client';

import { useEffect, useRef, useState } from 'react';
import { CurrencySelect } from './CurrencySelect';
import { currencies, getJson, HttpError, type Currency, type LatestQuote, won } from './model';

const conditions = {
  below: '이하일 때',
  above: '이상일 때',
  percent_change: '변동률(%)',
};
type Condition = keyof typeof conditions;
type Alert = { id: number; currency_code: Currency; condition: Condition; threshold: number };

function jsonPost(body: object): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export default function Alerts({ currency, onCurrency, quotes, quoteError }: {
  currency: Currency;
  onCurrency: (currency: Currency) => void;
  quotes?: LatestQuote[];
  quoteError?: string;
}) {
  const [alerts, setAlerts] = useState<Alert[]>();
  const [signedIn, setSignedIn] = useState<boolean>();
  const [token, setToken] = useState('');
  const [condition, setCondition] = useState<Condition>('below');
  const [threshold, setThreshold] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const attempted = useRef(new Map<number, { observation: string; at: number }>());

  async function reload(signal?: AbortSignal) {
    try {
      const result = await getJson<Alert[]>('/api/alerts/', { signal });
      if (signal?.aborted) return;
      setSignedIn(true);
      setAlerts(result);
    } catch (error) {
      if (signal?.aborted) return;
      if (error instanceof HttpError && error.status === 401) {
        setSignedIn(false);
        setAlerts(undefined);
        return;
      }
      setMessage('알림 설정을 불러오지 못했습니다.');
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => reload(controller.signal));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!signedIn || !alerts?.length || !quotes?.length || quoteError || document.visibilityState !== 'visible') return;

    const current = new Map(quotes.map((quote) => [quote.currency_code, quote]));
    for (const alert of alerts) {
      const quote = current.get(alert.currency_code);
      if (!quote || quote.quality !== 'live' || !quote.quote_at) continue;
      if (alert.condition === 'below' && quote.rate > alert.threshold) continue;
      if (alert.condition === 'above' && quote.rate < alert.threshold) continue;
      const observation = quote.quote_at + ':' + quote.rate;
      const previous = attempted.current.get(alert.id);
      if (previous?.observation === observation && Date.now() - previous.at < 119_000) continue;
      const attempt = { observation, at: Date.now() };
      attempted.current.set(alert.id, attempt);
      void getJson<{ triggered: boolean; message?: string }>('/api/alerts/' + alert.id + '/claim', jsonPost({
        currency_code: alert.currency_code,
        observed_at: quote.quote_at,
      })).then((result) => {
        if (!result.triggered) return;
        const body = result.message ?? (alert.currency_code + ' 환율이 설정한 조건에 도달했습니다.');
        setMessage(body);
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('Swap Spot 환율 알림', { body });
          }
        } catch {
          // The message above is also available when the platform rejects a system notification.
        }
      }).catch((error: Error) => {
        if (attempted.current.get(alert.id) === attempt) attempted.current.delete(alert.id);
        if (error instanceof HttpError && error.status === 401) void reload();
        if (!(error instanceof HttpError) || (error.status !== 401 && error.status !== 404)) {
          setMessage('환율 알림을 확인하지 못했습니다.');
        }
      });
    }
  }, [alerts, quoteError, quotes, signedIn]);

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
      attempted.current.delete(id);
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
