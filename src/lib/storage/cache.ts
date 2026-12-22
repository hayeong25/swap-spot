import { getCache } from '@vercel/functions';

const namespace = 'swap-spot:' + (process.env.VERCEL_PROJECT_ID ?? 'local') + ':' + (process.env.VERCEL_ENV ?? 'local') + ':v1:';
const pending = new Map<string, Promise<unknown>>();
const local = new Map<string, { value: unknown; expires: number }>();

export async function readCache<T>(key: string): Promise<T | undefined> {
  try {
    if (process.env.VERCEL) return ((await getCache().get(namespace + key)) ?? undefined) as T | undefined;
    const entry = local.get(key);
    return entry && entry.expires > Date.now() ? entry.value as T : undefined;
  } catch {
    console.warn('Runtime cache read failed');
    return undefined;
  }
}

export async function writeCache(key: string, value: unknown, ttl: number): Promise<void> {
  try {
    if (process.env.VERCEL) {
      await getCache().set(namespace + key, value, { ttl, tags: [namespace + key] });
    } else {
      local.set(key, { value, expires: Date.now() + ttl * 1000 });
    }
  } catch {
    console.warn('Runtime cache write failed');
  }
}

export async function clearCache(key: string): Promise<void> {
  try {
    if (process.env.VERCEL) await getCache().expireTag(namespace + key);
    else local.delete(key);
  } catch {
    console.warn('Runtime cache invalidation failed');
  }
}

export async function shareInFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const result = run();
  pending.set(key, result);
  try {
    return await result;
  } finally {
    pending.delete(key);
  }
}
