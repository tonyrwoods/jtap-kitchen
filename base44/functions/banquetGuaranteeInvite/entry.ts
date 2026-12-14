import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { sendEmailViaGmail } from '../../shared/sendEmailViaGmail.js';
import { esc, upsertBanquetPayment } from '../../shared/banquetPayments.js';

// Emails a banquet client a private link to confirm their final headcount.
// Staff only. The token is reused, so resending does not invalidate a link the
// client already has.
function resolveAppUrl(req) {
  return req.headers.get('x-base44-app-url') || Deno.env.get('APP_URL') || '';
}

function guaranteeEmail({ firstName, eventName, functionDate, beoNumber, deadline, url }) {
  return `
<div style="font-family:Inter,Arial,sans-serif;color:#1c1a17;line-height:1.6;max-width:600px">
  <div style="background:#c48931;color:#000;padding:20px 28px;border-radius:24px 24px 0 0">
    <p style="margin:0;font-size:18px;font-weight:700">JTAP Kitchen</p>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:0;border-radius:0 0 24px 24px;padding:28px">
    <p>Hi ${esc(firstName)},</p>
    <p>We are finalizing the kitchen plan for your banquet${eventName ? `, <strong>${esc(eventName)}</strong>` : ''}${functionDate ? ` on <strong>${esc(functionDate)}</strong>` : ''}${beoNumber ? ` (${esc(beoNumber)})` : ''}.</p>
    <p>Please confirm your <strong>final guest count</strong> using the link below${deadline ? `. We need your number by <strong>${esc(deadline)}</strong>, as the count you confirm is what we prepare and bill for` : ', as the count you confirm is what we prepare and bill for'}.</p>
    <p style="margin:24px 0">
      <a href="${url}" style="display:inline-block;background:#c48931;color:#000;padding:14px 28px;border-radius:24px;text-decoration:none;font-weight:700">Confirm my final count</a>
    </p>
    <p style="font-size:14px;color:#78736d">This link is unique to your event. Questions? Call us at 901-213-8085.</p>
  </div>
</div>`;
}

export default async function (req: Request): Promise<Response> {
  try {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });

    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'staff') {
      return Response.json({ error: 'Forbidden — staff only' }, { status: 403 });
    }

    const payload = await req.json().catch(() => ({}));
    const beoId = String(payload.beo_id || '').trim();
    const to = String(payload.to || '').trim();
    if (!beoId) return Response.json({ error: 'beo_id is required' }, { status: 400 });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
      return Response.json({ error: 'A valid client email is required.' }, { status: 400 });
    }

    const appUrl = resolveAppUrl(req);
    if (!appUrl) return Response.json({ error: 'App URL not configured' }, { status: 500 });

    const found = await base44.entities.BanquetPayment.filter({ beo_id: beoId }, { limit: 1 });
    const existing = (found.items || found || [])[0] || null;

    const token = existing?.guarantee_token || crypto.randomUUID().replace(/-/g, '');
    const deadline = String(payload.guarantee_deadline || existing?.guarantee_deadline || '');
    const url = `${appUrl}/banquet-guarantee/${token}`;

    await upsertBanquetPayment(
      base44,
      {
        beo_id: beoId,
        beo_number: String(payload.beo_number || ''),
        event_name: String(payload.event_name || ''),
        client_name: String(payload.client_name || ''),
        client_email: to,
        client_phone: String(payload.client_phone || ''),
        function_date: String(payload.function_date || ''),
        guests: { guaranteed: payload.guest_count || 0 },
      },
      {
        guarantee_token: token,
        guarantee_link_sent_at: new Date().toISOString(),
        ...(deadline ? { guarantee_deadline: deadline } : {}),
      }
    );

    try {
      await sendEmailViaGmail(base44, {
        to,
        subject: 'Please confirm your final guest count — JTAP Kitchen',
        body: guaranteeEmail({
          firstName: String(payload.client_name || '').split(' ')[0] || 'there',
          eventName: payload.event_name,
          functionDate: payload.function_date,
          beoNumber: payload.beo_number,
          deadline,
          url,
        }),
      });
    } catch (mailErr) {
      console.error('banquetGuaranteeInvite: email failed', (mailErr as Error).message);
      return Response.json({ error: 'The email could not be sent. Copy the link and send it yourself.', url }, { status: 502 });
    }

    return Response.json({ success: true, url });
  } catch (error) {
    console.error('banquetGuaranteeInvite: unhandled error', (error as Error).message);
    return Response.json({ error: 'Server error', detail: (error as Error).message }, { status: 500 });
  }
}