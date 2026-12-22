import { mayTrigger, meetsCondition } from '../../lib/alerts/rules';
import { getJson, HttpError, type Currency, type LatestQuote } from './model';
import type { RequestResource } from './request-resource';

type Alert = {
  id: number;
  currency_code: Currency;
  condition: 'below' | 'above' | 'percent_change';
  threshold: number;
  last_triggered_at?: string | null;
};
type Snapshot = { alerts?: Alert[]; signedIn?: boolean; message: string };
type Claim = { triggered: boolean; message?: string; last_triggered_at?: string | null };

const initialSnapshot: Snapshot = { message: '' };

export function jsonPost(body: object): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function createAlertMonitor(quotes: RequestResource<LatestQuote[]>) {
  const listeners = new Set<() => void>();
  const pending = new Set<number>();
  const attempts = new Map<number, { quoteAt: string; rate: number; attemptedAt: number }>();
  let snapshot = initialSnapshot;
  let lifetime: AbortController | undefined;
  let stop: (() => void) | undefined;
  let reloadVersion = 0;

  function update(patch: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  }

  async function reload() {
    const signal = lifetime?.signal;
    if (!signal || signal.aborted) return;
    const version = ++reloadVersion;
    try {
      const alerts = await getJson<Alert[]>('/api/alerts/', { signal });
      if (signal.aborted || version !== reloadVersion) return;
      update({ signedIn: true, alerts });
      checkQuotes();
    } catch (error) {
      if (signal.aborted || version !== reloadVersion) return;
      if (error instanceof HttpError && error.status === 401) {
        update({ signedIn: false, alerts: undefined });
      } else {
        update({ message: '알림 설정을 불러오지 못했습니다.' });
      }
    }
  }

  async function claim(alert: Alert, quoteAt: string, rate: number, signal: AbortSignal) {
    pending.add(alert.id);
    attempts.set(alert.id, { quoteAt, rate, attemptedAt: Date.now() });
    try {
      const result = await getJson<Claim>('/api/alerts/' + alert.id + '/claim', {
        ...jsonPost({ currency_code: alert.currency_code, observed_at: quoteAt }),
        signal,
      });
      if (signal.aborted || !snapshot.alerts?.some(({ id }) => id === alert.id)) return;
      const lastTriggeredAt = result.last_triggered_at ?? (result.triggered ? new Date().toISOString() : null);
      if (lastTriggeredAt) {
        update({
          alerts: snapshot.alerts.map((item) => item.id === alert.id ? { ...item, last_triggered_at: lastTriggeredAt } : item),
        });
      }
      if (!result.triggered) return;

      const body = result.message ?? alert.currency_code + ' 환율이 설정한 조건에 도달했습니다.';
      update({ message: body });
      if (document.visibilityState === 'visible' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('Swap Spot 환율 알림', { body });
        } catch {
          // The in-page message remains available when system notifications are unavailable.
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      attempts.delete(alert.id);
      if (error instanceof HttpError && error.status === 401) void reload();
      else if (!(error instanceof HttpError) || error.status !== 404) update({ message: '환율 알림을 확인하지 못했습니다.' });
    } finally {
      if (!signal.aborted) pending.delete(alert.id);
    }
  }

  function checkQuotes() {
    const signal = lifetime?.signal;
    const current = quotes.getSnapshot();
    if (!signal || signal.aborted || document.visibilityState !== 'visible' ||
        !snapshot.signedIn || !current?.data || current.error) return;

    const byCurrency = new Map(current.data.map((quote) => [quote.currency_code, quote]));
    const now = new Date();
    for (const alert of snapshot.alerts ?? []) {
      const quote = byCurrency.get(alert.currency_code);
      if (quote?.quality !== 'live' || !quote.quote_at || pending.has(alert.id)) continue;
      const previous = attempts.get(alert.id);
      if (previous?.quoteAt === quote.quote_at && previous.rate === quote.rate &&
          now.getTime() - previous.attemptedAt < 119_000) continue;
      if (!mayTrigger({ is_active: true, last_triggered_at: alert.last_triggered_at ?? null }, now)) continue;
      if (meetsCondition(alert.condition, alert.threshold, quote.rate, quote.previous_daily_rate)) {
        void claim(alert, quote.quote_at, quote.rate, signal);
      }
    }
  }

  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => initialSnapshot,
    setMessage: (message: string) => update({ message }),
    reload,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) {
        const controller = new AbortController();
        lifetime = controller;
        const unsubscribeQuotes = quotes.subscribe(checkQuotes);
        const timer = window.setTimeout(reload, 0);
        stop = () => {
          window.clearTimeout(timer);
          unsubscribeQuotes();
          controller.abort();
          pending.clear();
          attempts.clear();
          lifetime = undefined;
        };
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        stop?.();
        stop = undefined;
      };
    },
  };
}
