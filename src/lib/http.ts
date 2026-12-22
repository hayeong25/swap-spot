import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { dateSchema } from './rates/contracts';

export class HttpError extends Error {
  constructor(readonly status: number, readonly detail: unknown) {
    super(typeof detail === 'string' ? detail : 'Invalid request');
  }
}

export function parseCurrency(value: string): string {
  const code = value.trim().toUpperCase();
  if (!/^\p{L}{1,5}$/u.test(code)) throw new HttpError(400, 'Invalid currency code');
  return code;
}

export function validationError(field: string, input: unknown, message: string, source = 'query'): HttpError {
  return new HttpError(422, [{ loc: [source, field], msg: message, type: 'value_error', input }]);
}

export function parseDays(value: string | null): number {
  if (value === null) return 30;
  const days = Number(value);
  if (!/^[+\-]?\d+$/.test(value.trim()) || days < 1 || days > 365) {
    throw validationError('days', value, 'Input should be an integer between 1 and 365');
  }
  return days;
}

export function parseTravelDate(value: string | null): string {
  const date = dateSchema.safeParse(value);
  if (!date.success) throw validationError('travel_date', value, 'Input should be a date in YYYY-MM-DD format');
  return date.data;
}

export function secretEquals(actual: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(actual), digest(expected));
}

export function requireSameOrigin(request: Request): void {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    throw new HttpError(403, 'Invalid request origin');
  }
}

export async function jsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw validationError('body', null, 'Invalid JSON', 'body');
  }
}

export async function respond(run: () => unknown | Promise<unknown>) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const data = await run();
    if (data instanceof Response) return data;
    return NextResponse.json(data, { headers });
  } catch (error) {
    if (error instanceof HttpError) return NextResponse.json({ detail: error.detail }, { status: error.status, headers });
    if (error instanceof ZodError) {
      return NextResponse.json({
        detail: error.issues.map((issue) => ({ loc: ['body', ...issue.path], msg: issue.message, type: issue.code })),
      }, { status: 422, headers });
    }
    console.error('Request failed', error instanceof Error ? error.name : 'unknown_error');
    return NextResponse.json({ detail: 'Service temporarily unavailable' }, { status: 503, headers });
  }
}
