import { requireAlertOwner } from '@/lib/alerts/session';
import { jsonBody, requireSameOrigin, respond } from '@/lib/http';
import { alertInputSchema, createAlert, listAlerts } from '@/lib/storage/alerts';

export async function GET() {
  return respond(async () => {
    await requireAlertOwner();
    return listAlerts();
  });
}

export async function POST(request: Request) {
  return respond(async () => {
    requireSameOrigin(request);
    await requireAlertOwner();
    return createAlert(alertInputSchema.parse(await jsonBody(request)));
  });
}
