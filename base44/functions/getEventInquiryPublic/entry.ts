import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { enforceRateLimit } from '../../shared/rateLimit.js';
import { verifyInquiryToken } from '../../shared/inquiryToken.js';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    let payload = {};
    try { payload = await req.json(); } catch {}
    let id = payload?.id;
    let token = payload?.t;
    if (!id || !token) {
      const url = new URL(req.url);
      if (!id) id = url.searchParams.get('id');
      if (!token) token = url.searchParams.get('t');
    }
    if (!id) return Response.json({ error: 'id is required' }, { status: 400 });

    // Public endpoint (backs the post-checkout deposit-confirmed page, which must
    // be reachable without login), so the link itself has to prove it came from
    // this app: the id alone no longer unlocks the inquiry. Reject anything
    // unsigned before doing any work.
    if (!(await verifyInquiryToken(id, token))) {
      return Response.json({ error: 'This confirmation link is not valid.' }, { status: 403 });
    }

    // Rate-limit by id to blunt enumeration/abuse.
    const rl = await enforceRateLimit(req, base44, 'getEventInquiryPublic', id, 30, 600000);
    if (rl) return rl;

    const inq = await base44.asServiceRole.entities.EventCenterInquiry.get(id);
    if (!inq) return Response.json({ error: 'not found' }, { status: 404 });

    return Response.json({
      id: inq.id,
      contact_name: inq.contact_name,
      package: inq.package,
      package_name: inq.package_name,
      preferred_date: inq.preferred_date,
      event_date: inq.event_date,
      guest_count: inq.guest_count,
      event_type: inq.event_type,
      deposit_amount: inq.deposit_amount,
      deposit_status: inq.deposit_status,
      estimated_total: inq.estimated_total,
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}