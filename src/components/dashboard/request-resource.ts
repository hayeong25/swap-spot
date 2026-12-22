import { useMemo, useSyncExternalStore } from 'react';
import { getJson } from './model';

type Listener = () => void;
type RequestSnapshot<T> = { data?: T; error?: string };
export type RequestResource<T> = {
  subscribe: (listener: Listener) => () => void;
  getSnapshot: () => RequestSnapshot<T> | undefined;
};

const serverSnapshot = () => undefined;

export function createRequestResource<T>(
  path: string | null,
  options: { refreshOnFocus?: boolean; visibleInterval?: number } = {},
): RequestResource<T> {
  const listeners = new Set<Listener>();
  const { refreshOnFocus, visibleInterval } = options;
  let snapshot: RequestSnapshot<T> | undefined;
  let request: AbortController | undefined;
  let timer: number | undefined;
  let timeout: number | undefined;

  function publish(next: RequestSnapshot<T>) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  function stopRequest() {
    window.clearTimeout(timer);
    window.clearTimeout(timeout);
    request?.abort();
    request = undefined;
  }

  async function refresh() {
    if (!path || !listeners.size || request) return;
    if (visibleInterval && document.visibilityState !== 'visible') return;
    window.clearTimeout(timer);

    const controller = new AbortController();
    request = controller;
    const startedAt = Date.now();
    let timedOut = false;
    if (visibleInterval) {
      timeout = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 20_000);
    }

    try {
      const data = await getJson<T>(path, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (refreshOnFocus && snapshot?.data !== undefined && JSON.stringify(snapshot.data) === JSON.stringify(data)) {
        if (snapshot.error) publish({ data: snapshot.data });
      } else {
        publish({ data });
      }
    } catch (error) {
      if (request === controller && (!controller.signal.aborted || timedOut)) {
        publish({ data: snapshot?.data, error: error instanceof Error ? error.message : '조회하지 못했습니다.' });
      }
    } finally {
      if (request === controller) {
        window.clearTimeout(timeout);
        request = undefined;
        if (listeners.size && visibleInterval && document.visibilityState === 'visible') {
          timer = window.setTimeout(refresh, Math.max(0, visibleInterval - (Date.now() - startedAt)));
        }
      }
    }
  }

  function onVisibility() {
    if (visibleInterval && document.visibilityState !== 'visible') stopRequest();
    if (document.visibilityState === 'visible') void refresh();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (!path) return () => {};
      listeners.add(listener);
      if (listeners.size === 1) {
        timer = window.setTimeout(refresh, 0);
        if (visibleInterval || refreshOnFocus) document.addEventListener('visibilitychange', onVisibility);
        if (refreshOnFocus) window.addEventListener('focus', onVisibility);
      }

      return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        stopRequest();
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('focus', onVisibility);
      };
    },
  };
}

export function useRequestSnapshot<T>(resource: RequestResource<T>) {
  return useSyncExternalStore(resource.subscribe, resource.getSnapshot, serverSnapshot);
}

export function useRequest<T>(path: string | null, refreshOnFocus = false) {
  const resource = useMemo(() => createRequestResource<T>(path, { refreshOnFocus }), [path, refreshOnFocus]);
  return useRequestSnapshot(resource);
}
