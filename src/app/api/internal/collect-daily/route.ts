import { NextResponse } from 'next/server';
import { HttpError, respond, secretEquals } from '@/lib/http';
import { collectDailyWindow } from '@/lib/rates/collect';
import { businessDate } from '@/lib/rates/contracts';
import { fetchCanonicalRates } from '@/lib/rates/daily-source';
import { getHistory, persistHistory } from '@/lib/storage/history';

export const maxDuration = 120;
export async function POST(request: Request) {
  return respond(async () => {
    const secret = process.env.CRON_SECRET;
    const authorization = request.headers.get('authorization');
    if (!secret || !authorization || !secretEquals(authorization, 'Bearer ' + secret)) {
      throw new HttpError(401, 'Unauthorized');
    }
    const scheduledAt = request.headers.get('ce-vssscheduledat');
    const scheduleTime = scheduledAt ? new Date(scheduledAt) : new Date();
    if (!Number.isFinite(scheduleTime.getTime())) throw new HttpError(400, 'Invalid schedule time');
    const day = businessDate(scheduleTime);
    const report = await collectDailyWindow(day, await getHistory(), fetchCanonicalRates, persistHistory);
    console.info('Daily rate collection', { scheduleDay: day, ...report });
    return NextResponse.json(report, { status: report.failed.length ? 502 : 200, headers: { 'Cache-Control': 'no-store' } });
  });
}
