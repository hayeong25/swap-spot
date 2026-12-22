import { computeTiming } from '@/lib/rates/timing';
import { parseCurrency, respond } from '@/lib/http';
import { getAnalysisInput } from '@/lib/rates/analysis-input';

export async function GET(_request: Request, context: { params: Promise<{ currency: string }> }) {
  return respond(async () => {
    const code = parseCurrency((await context.params).currency);
    const now = new Date();
    const input = await getAnalysisInput(code, now);
    return computeTiming(code, input.rates, input.latest, now);
  });
}
