import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { sendEmailViaGmail } from '../../shared/sendEmailViaGmail.js';
import { sendSms } from '../../shared/sendSms.js';
import {
  round2,
  money,
  esc,
  loadLedgerBeo,
  createStripeBanquetLink,
  upsertBanquetPayment,
} from '../../shared/banquetPayments.js';

// Payment link for a banquet (BEO). Staff only.
//   op: "create" → Stripe Checkout Session for part or all of the Ledger balance
//   op: "email"  → emails an already-created link to the client
//   op: "sms"    → texts the same link to the client
// The amount is validated against the balance held in the JTAP Ledger, never
// against a figure the browser sends. Each link is remembered on the event so
// staff can see whether it is waiting, paid or expired.
function resolveAppUrl(req) {
  return req.headers.get('x-base44-app-url') || Deno.env.get('APP_URL') || '';
}

function linkEmail({ firstName, amount, totalDue, remaining, url, eventName, functionDate, beoNumber }) {
  return `
<div style="font-family:Inter,Arial,sans-serif;color:#1c1a17;line-height:1.6;max-width:600px">
  <div style="background:#c48931;color:#000;padding:20px 28px;border-radius:24px 24px 0 0">
    <p style="margin:0;font-size:18px;font-weight:700">JTAP Kitchen</p>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:0;border-radius:0 0 24px 24px;padding:28px">
    <p>Hi ${esc(firstName)},</p>
    <p>Here is the secure payment link for your banquet${eventName ? `, <strong>${esc(eventName)}</strong>` : ''}${functionDate ? ` on <strong>${esc(functionDate)}</strong>` : ''}${beoNumber ? ` (${esc(beoNumber)})` : ''}.</p>
    <p style="font-size:22px;font-weight:700;margin:20px 0 4px">${money(amount)}</p>
    <p style="margin:0 0 16px;color:#78736d;font-size:14px">Down payment toward your banquet balance</p>
    ${totalDue > 0 ? `<p style="margin:0 0 20px;font-size:14px;line-height:1.9">
      Total due on the event: <strong>${money(totalDue)}</strong><br>
      Paying today: <strong>${money(amount)}</strong><br>
      Remaining after this payment: <strong>${money(remaining)}</strong>
    </p>` : ''}
    <p style="margin:24px 0">
      <a href="${url}" style="display:inline-block;background:#c48931;color:#000;padding:14px 28px;border-radius:24px;text-decoration:none;font-weight:700">Pay ${money(amount)} securely</a>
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
    const op = payload.op || 'create';

    if (op === 'email') {
      const to = String(payload.to || '').trim();
      const url = String(payload.url || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
        return Response.json({ error: 'A valid client email is required.' }, { status: 400 });
      }
      if (!url.startsWith('https://checkout.stripe.com/')) {
        return Response.json({ error: 'Create the payment link first.' }, { status: 400 });
      }
      const amount = round2(payload.amount);
      const totalDue = round2(payload.total);
      try {
        await sendEmailViaGmail(base44, {
          to,
          subject: 'Payment link for your banquet — JTAP Kitchen',
          body: linkEmail({
            firstName: String(payload.client_name || '').split(' ')[0] || 'there',
            amount,
            totalDue,
            remaining: Math.max(0, round2(totalDue - amount)),
            url,
            eventName: payload.event_name,
            functionDate: payload.function_date,
            beoNumber: payload.beo_number,
          }),
        });
      } catch (mailErr) {
        console.error('banquetPaymentLink: email failed', (mailErr as Error).message);
        return Response.json({ error: 'The email could not be sent. Copy the link and send it yourself.' }, { status: 502 });
      }
      if (payload.beo_id) {
        try {
          await upsertBanquetPayment(base44, { beo_id: payload.beo_id, beo_number: payload.beo_number, event_name: payload.event_name, client_name: payload.client_name, function_date: payload.function_date }, {
            payment_link_status: 'Sent',
            payment_link_sent_at: new Date().toISOString(),
          });
        } catch (err) {
          console.error('banquetPaymentLink: could not mark link sent', (err as Error).message);
        }
      }
      return Response.json({ success: true });
    }

    if (op === 'sms') {
      const phone = String(payload.phone || '').trim();
      const url = String(payload.url || '').trim();
      if (phone.replace(/\D/g, '').length < 10) {
        return Response.json({ error: 'A valid client phone number is required.' }, { status: 400 });
      }
      if (!url.startsWith('https://checkout.stripe.com/')) {
        return Response.json({ error: 'Create the payment link first.' }, { status: 400 });
      }
      const amount = round2(payload.amount);
      const accountSid = secrets.get('TWILIO_ACCOUNT_SID');
      const authToken = secrets.get('TWILIO_AUTH_TOKEN');
      const fromNumber = secrets.get('TWILIO_FROM_NUMBER');
      if (!accountSid || !authToken || !fromNumber) {
        return Response.json({ error: 'Texting is not configured.' }, { status: 500 });
      }
      try {
        await sendSms({
          to: phone,
          body: `JTAP Kitchen: secure payment link for ${payload.event_name || 'your banquet'} — pay ${money(amount)} here: ${url} Reply STOP to opt out.`,
          accountSid,
          authToken,
          fromNumber,
          base44,
        });
      } catch (smsErr) {
        console.error('banquetPaymentLink: sms failed', (smsErr as Error).message);
        return Response.json({ error: 'The text could not be sent. Copy the link and send it yourself.' }, { status: 502 });
      }
      if (payload.beo_id) {
        try {
          await upsertBanquetPayment(base44, { beo_id: payload.beo_id, beo_number: payload.beo_number, event_name: payload.event_name, client_name: payload.client_name, function_date: payload.function_date }, {
            payment_link_status: 'Sent',
            payment_link_sent_at: new Date().toISOString(),
          });
        } catch (err) {
          console.error('banquetPaymentLink: could not mark link sent', (err as Error).message);
        }
      }
      return Response.json({ success: true });
    }

    if (op !== 'create') return Response.json({ error: 'Unknown operation' }, { status: 400 });

    const beoId = String(payload.beo_id || '').trim();
    if (!beoId) return Response.json({ error: 'beo_id is required' }, { status: 400 });

    const apiKey = secrets.get('JTAP_KITCHEN_API_KEY');
    const stripeSecret = secrets.get('STRIPE_SECRET_KEY');
    const appUrl = resolveAppUrl(req);
    if (!apiKey || !stripeSecret || !appUrl) {
      console.error('banquetPaymentLink: configuration missing');
      return Response.json({ error: 'Payments not configured' }, { status: 500 });
    }

    const beo = await loadLedgerBeo(apiKey, beoId, String(payload.function_date || ''));
    if (!beo) return Response.json({ error: 'This banquet event could not be found in the Ledger.' }, { status: 404 });

    const balance = round2(beo.totals?.balance_due);
    if (!(balance >= 0.5)) {
      return Response.json({ error: 'This event has no balance outstanding.' }, { status: 400 });
    }
    const amount = round2(payload.amount);
    if (!(amount >= 0.5) || amount > balance + 0.005) {
      return Response.json({ error: `Enter an amount between $0.50 and ${money(balance)}.` }, { status: 400 });
    }

    let link;
    try {
      link = await createStripeBanquetLink({
        stripeSecret,
        appUrl,
        beo,
        amount,
        email: String(payload.email || '').trim(),
      });
    } catch (err) {
      return Response.json({ error: 'Could not create the payment link.' }, { status: 502 });
    }

    try {
      await upsertBanquetPayment(base44, beo, {
        payment_link_url: link.url,
        payment_link_amount: amount,
        payment_link_status: 'Created',
        payment_link_expires_at: link.expiresAt,
      });
    } catch (err) {
      console.error('banquetPaymentLink: could not save the link', (err as Error).message);
    }

    return Response.json({ url: link.url, amount, balance_due: balance });
  } catch (error) {
    console.error('banquetPaymentLink: unhandled error', (error as Error).message);
    return Response.json({ error: 'Server error', detail: (error as Error).message }, { status: 500 });
  }
}