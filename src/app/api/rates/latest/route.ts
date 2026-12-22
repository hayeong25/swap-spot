import { respond } from '@/lib/http';
import { getLatestQuotesWithTiming } from '@/lib/analysis/input';

export const dynamic = 'force-dynamic';
export async function GET() {
  return respond(() => getLatestQuotesWithTiming());
}
