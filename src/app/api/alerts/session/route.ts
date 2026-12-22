import { NextResponse } from 'next/server';
import { z } from 'zod';
import { alertCookie, startAlertSession } from '@/lib/alerts/session';
import { jsonBody, requireSameOrigin, respond } from '@/lib/http';

export async function POST(request: Request) {
  return respond(async () => {
    requireSameOrigin(request);
    const { token } = z.object({ token: z.string().min(1).max(256) }).parse(await jsonBody(request));
    const session = await startAlertSession(token);
    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.set(alertCookie, session.value, {
      httpOnly: true, secure: new URL(request.url).protocol === 'https:', sameSite: 'strict', path: '/', maxAge: session.maxAge,
    });
    return response;
  });
}

export async function DELETE(request: Request) {
  return respond(() => {
    requireSameOrigin(request);
    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    response.cookies.delete(alertCookie);
    return response;
  });
}
