import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { enforceRateLimit } from '../../shared/rateLimit.js';

// Public endpoint behind the client's headcount link. Only the details printed
// on the link are exposed — never payment figures.
//   op: "get"    → the event the token belongs to
//   op: "submit" → saves the client's final guest count
export default async function (req: Request): Promise<Response> {
  try {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });

    const base44 = createClientFromRequest(req);
    const payload = await req.json().catch(() => ({}));
    const token = String(payload.token || '').trim();
    if (!token) return Response.json({ error: 'token required' }, { status: 400 });

    const rl = await enforceRateLimit(req, base44, 'banquet-guarantee', token, 30, 600000);
    if (rl) return rl;

    const db = base44.asServiceRole;
    const found = await db.entities.BanquetPayment.filter({ guarantee_token: token }, { limit: 1 });
    const record = (found.items || found || [])[0] || null;
    if (!record) return Response.json({ error: 'This link is not valid.' }, { status: 404 });

    const view = {
      client_name: record.client_name || '',
      event_name: record.event_name || '',
      function_date: record.event_date || '',
      beo_number: record.beo_number || '',
      guest_count: Number(record.guest_count) || 0,
      guarantee_deadline: record.guarantee_deadline || '',
      guaranteed_count: Number(record.guaranteed_count) || 0,
      guarantee_confirmed_at: record.guarantee_confirmed_at || '',
    };

    const op = payload.op || 'get';
    if (op === 'get') return Response.json({ event: view });
    if (op !== 'submit') return Response.json({ error: 'Unknown operation' }, { status: 400 });

    const count = Math.round(Number(payload.count));
    if (!(count >= 1) || count > 2000) {
      return Response.json({ error: 'Enter the number of guests attending (1–2000).' }, { status: 400 });
    }

    const confirmedAt = new Date().toISOString();
    await db.entities.BanquetPayment.update(record.id, {
      guaranteed_count: count,
      guarantee_confirmed_at: confirmedAt,
    });

    return Response.json({
      success: true,
      event: { ...view, guaranteed_count: count, guarantee_confirmed_at: confirmedAt },
    });
  } catch (error) {
    console.error('banquetGuarantee: unhandled error', (error as Error).message);
    return Response.json({ error: 'Server error' }, { status: 500 });
  }
}