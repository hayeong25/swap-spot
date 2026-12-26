import { BlobPreconditionFailedError, get, put } from '@vercel/blob';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

export class ConcurrentWriteError extends Error {
  constructor() {
    super('The stored data changed');
  }
}

type Snapshot = { value: unknown; etag: string };
export interface JsonStore {
  read(key: string): Promise<Snapshot | null>;
  write(key: string, value: unknown, previous: string | null): Promise<void>;
}

class BlobJsonStore implements JsonStore {
  async read(key: string): Promise<Snapshot | null> {
    // Blob's compressed responses use weak ETags, which cannot match a conditional write.
    const result = await get(key, {
      access: 'private',
      useCache: false,
      headers: { 'Accept-Encoding': 'identity' },
    });
    if (!result) return null;
    if (result.statusCode !== 200 || !result.stream) throw new Error('Blob read failed');
    return { etag: result.blob.etag, value: await new Response(result.stream).json() };
  }

  async write(key: string, value: unknown, previous: string | null): Promise<void> {
    try {
      await put(key, JSON.stringify(value), {
        access: 'private',
        contentType: 'application/json',
        allowOverwrite: previous !== null,
        ...(previous === null ? {} : { ifMatch: previous }),
      });
    } catch (error) {
      if (
        error instanceof BlobPreconditionFailedError ||
        (previous === null && await this.read(key))
      ) {
        throw new ConcurrentWriteError();
      }
      throw error;
    }
  }
}

const localWrites = new Map<string, Promise<void>>();

export class LocalJsonStore implements JsonStore {
  constructor(readonly root: string) {}

  async read(key: string): Promise<Snapshot | null> {
    return this.readPath(resolve(this.root, key));
  }

  private async readPath(path: string): Promise<Snapshot | null> {
    try {
      const data = await readFile(path);
      return { etag: createHash('sha256').update(data).digest('hex'), value: JSON.parse(data.toString('utf8')) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async write(key: string, value: unknown, previous: string | null): Promise<void> {
    const path = resolve(this.root, key);
    const prior = localWrites.get(path) ?? Promise.resolve();
    const next = prior.catch(() => {}).then(async () => {
      const current = await this.readPath(path);
      if ((current?.etag ?? null) !== previous) throw new ConcurrentWriteError();
      await mkdir(dirname(path), { recursive: true });
      const temporary = path + '.' + randomUUID() + '.tmp';
      try {
        await writeFile(temporary, JSON.stringify(value), 'utf8');
        await rename(temporary, path);
      } finally {
        await rm(temporary, { force: true });
      }
    });
    localWrites.set(path, next);
    try {
      await next;
    } finally {
      if (localWrites.get(path) === next) localWrites.delete(path);
    }
  }
}

export function jsonStore(): JsonStore {
  if (process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return new BlobJsonStore();
  return new LocalJsonStore(process.env.RATE_DATA_DIR ?? '.data');
}

export async function updateJson<T, Result>(
  store: JsonStore,
  key: string,
  decode: (value: unknown) => T,
  update: (current: T) => { next?: T; result: Result },
): Promise<Result> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const snapshot = await store.read(key);
    const { next, result } = update(decode(snapshot?.value));
    if (next === undefined) return result;
    try {
      await store.write(key, next, snapshot?.etag ?? null);
      return result;
    } catch (error) {
      if (!(error instanceof ConcurrentWriteError) || attempt === 3) throw error;
    }
  }
  throw new ConcurrentWriteError();
}
