import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { fetchLedgerEvents, isoDate } from '../../shared/banquetPayments.js';
import { buildBeoUpdateEmail } from '../../shared/beoEmail.js';
import { sendTransactionalEmail } from '../../shared/sendTransactionalEmail.js';

// Staff "Save and Send": emails the client their latest Banquet Event Order,
// pulled fresh from the JTAP Ledger (the source of truth for the BEO), so the
// message always reflects the current event details, menu and balance.

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'staff') {
      return Response.json({ error: 'Forbidden — staff only' }, { status: 403 });
    }

    const apiKey = secrets.get('JTAP_KITCHEN_API_KEY');
    if (!apiKey) {
      return Response.json({ error: 'JTAP_KITCHEN_API_KEY secret is not set' }, { status: 500 });
    }

    const payload = await req.json().catch(() => ({}));
    const beoId = typeof payload.beo_id === 'string' ? payload.beo_id.trim() : '';
    if (!beoId) return Response.json({ error: 'beo_id is required' }, { status: 400 });

    const now = new Date();
    const from = isoDate(new Date(now.getTime() - 60 * 86400000));
    const to = isoDate(new Date(now.getTime() + 400 * 86400000));
    const events = await fetchLedgerEvents(apiKey, from, to);
    const beo = events.find((e) => e.beo_id === beoId);
    if (!beo) {
      return Response.json({ error: 'Banquet event not found in the Ledger' }, { status: 404 });
    }

    const toEmail = String(beo.client_email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(toEmail)) {
      return Response.json({ error: 'This banquet event has no client email on file' }, { status: 400 });
    }

    const { subject, body } = buildBeoUpdateEmail(beo);
    await sendTransactionalEmail(base44, { to: toEmail, subject, body });

    return Response.json({ success: true, to: toEmail });
  } catch (error) {
    console.error('sendBeoUpdate error:', (error as Error).message);
    return Response.json(
      { error: 'Could not email the banquet event order', detail: (error as Error).message },
      { status: 500 }
    );
  }
}