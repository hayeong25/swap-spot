import { respond } from '@/lib/http';
import { getLatestQuotes } from '@/lib/rates/latest';

export const dynamic = 'force-dynamic';
export async function GET() {
  return respond(() => getLatestQuotes());
}
