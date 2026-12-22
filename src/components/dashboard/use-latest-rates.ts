'use client';

import { useEffect, useState } from 'react';
import { getJson, type LatestQuote } from './model';

export function useLatestRates() {
  const [result, setResult] = useState<{ quotes?: LatestQuote[]; error?: string }>({});

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let request: AbortController | undefined;
    const stop = () => {
      window.clearTimeout(timer);
      request?.abort();
      request = undefined;
    };

    const poll = async () => {
      if (!active || document.visibilityState !== 'visible' || request) return;

      const controller = new AbortController();
      request = controller;
      const startedAt = Date.now();
      let timedOut = false;
      const timeout = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 20_000);
      try {
        const quotes = await getJson<LatestQuote[]>('/api/rates/latest', { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ quotes });
      } catch (error) {
        if (request === controller && (!controller.signal.aborted || timedOut)) {
          setResult((previous) => ({
            ...previous,
            error: error instanceof Error ? error.message : '환율을 불러오지 못했습니다.',
          }));
        }
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) {
          request = undefined;
          if (active && document.visibilityState === 'visible') {
            timer = window.setTimeout(() => void poll(), Math.max(0, 120_000 - (Date.now() - startedAt)));
          }
        }
      }
    };

    const onVisibility = () => {
      stop();
      if (document.visibilityState === 'visible') void poll();
    };

    document.addEventListener('visibilitychange', onVisibility);
    const initial = window.setTimeout(() => void poll(), 0);
    return () => {
      active = false;
      window.clearTimeout(initial);
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return result;
}
