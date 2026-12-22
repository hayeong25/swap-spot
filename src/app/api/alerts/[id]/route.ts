import { requireAlertOwner } from '@/lib/alerts/session';
import { HttpError, requireSameOrigin, respond, validationError } from '@/lib/http';
import { deleteAlert } from '@/lib/storage/alerts';

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    requireSameOrigin(request);
    await requireAlertOwner();
    const { id } = await context.params;
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id))) {
      throw validationError('alert_id', id, 'Input should be a valid integer', 'path');
    }
    if (!await deleteAlert(Number(id))) throw new HttpError(404, 'Alert not found');
    return { ok: true };
  });
}
