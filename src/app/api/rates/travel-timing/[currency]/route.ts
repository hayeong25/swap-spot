import { computeTravelTiming } from '@/lib/rates/travel';
import { parseCurrency, parseTravelDate, respond } from '@/lib/http';
import { getAnalysisInput } from '@/lib/rates/analysis-input';

export async function GET(request: Request, context: { params: Promise<{ currency: string }> }) {
  return respond(async () => {
    const code = parseCurrency((await context.params).currency);
    const travelDate = parseTravelDate(new URL(request.url).searchParams.get('travel_date'));
    const now = new Date();
    const input = await getAnalysisInput(code, now);
    return computeTravelTiming(code, travelDate, input.rates, input.latest, now);
  });
}
