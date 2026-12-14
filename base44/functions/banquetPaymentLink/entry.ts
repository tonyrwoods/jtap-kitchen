import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { sendEmailViaGmail } from '../../shared/sendEmailViaGmail.js';

// Payment link for a banquet (BEO). Staff only.
//   op: "create" → Stripe Checkout Session for part or all of the Ledger balance
//   op: "email"  → emails an already-created link to the client
// The amount is validated against the balance held in the JTAP Ledger, never
// against a figure the browser sends.
const LEDGER_URL = 'https://jtapledger.base44.app/functions/beoKitchenApi';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const money = (n: number) => `$${round2(n).toFixed(2)}`;
const esc = (s: unknown) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function resolveAppUrl(req: Request) {
  return req.headers.get('x-base44-app-url') || Deno.env.get('APP_URL') || '';
}

async function loadBeo(apiKey: string, beoId: string, functionDate: string) {
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(functionDate || '')
    ? new Date(`${functionDate}T12:00:00Z`)
    : new Date();
  const from = isoDate(new Date(anchor.getTime() - 366 * 86400000));
  const to = isoDate(new Date(anchor.getTime() + 2 * 86400000));
  const res = await fetch(`${LEDGER_URL}?from=${from}&to=${to}`, {
    headers: { 'x-jtap-api-key': apiKey },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    console.error('banquetPaymentLink: ledger request failed', res.status, await res.text());
    return null;
  }
  const data = await res.json();
  return (data.reservations || []).find((e: any) => e.beo_id === beoId) || null;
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
      const remaining = Math.max(0, round2(totalDue - amount));
      const firstName = String(payload.client_name || '').split(' ')[0] || 'there';
      const body = `
<div style="font-family:Inter,Arial,sans-serif;color:#1c1a17;line-height:1.6;max-width:600px">
  <div style="background:#c48931;color:#000;padding:20px 28px;border-radius:24px 24px 0 0">
    <p style="margin:0;font-size:18px;font-weight:700">JTAP Kitchen</p>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:0;border-radius:0 0 24px 24px;padding:28px">
    <p>Hi ${esc(firstName)},</p>
    <p>Here is the secure payment link for your banquet${payload.event_name ? `, <strong>${esc(payload.event_name)}</strong>` : ''}${payload.function_date ? ` on <strong>${esc(payload.function_date)}</strong>` : ''}${payload.beo_number ? ` (${esc(payload.beo_number)})` : ''}.</p>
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
      try {
        await sendEmailViaGmail(base44, {
          to,
          subject: `Payment link for your banquet — JTAP Kitchen`,
          body,
        });
      } catch (mailErr) {
        console.error('banquetPaymentLink: email failed', (mailErr as Error).message);
        return Response.json({ error: 'The email could not be sent. Copy the link and send it yourself.' }, { status: 502 });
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

    const beo = await loadBeo(apiKey, beoId, String(payload.function_date || ''));
    if (!beo) return Response.json({ error: 'This banquet event could not be found in the Ledger.' }, { status: 404 });

    const balance = round2(beo.totals?.balance_due);
    if (!(balance >= 0.5)) {
      return Response.json({ error: 'This event has no balance outstanding.' }, { status: 400 });
    }
    const amount = round2(payload.amount);
    if (!(amount >= 0.5) || amount > balance + 0.005) {
      return Response.json({ error: `Enter an amount between $0.50 and ${money(balance)}.` }, { status: 400 });
    }

    const label = `JTAP Kitchen Banquet Deposit — ${beo.beo_number || beoId}`;
    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set('line_items[0][price_data][currency]', 'usd');
    params.set('line_items[0][price_data][unit_amount]', String(Math.round(amount * 100)));
    params.set('line_items[0][price_data][product_data][name]', label);
    params.set('line_items[0][quantity]', '1');
    params.set('client_reference_id', beoId);
    params.set('metadata[banquet_beo_id]', beoId);
    params.set('metadata[banquet_beo_number]', String(beo.beo_number || ''));
    params.set('metadata[banquet_event_name]', String(beo.event_name || ''));
    params.set('metadata[banquet_client_name]', String(beo.client_name || ''));
    params.set('metadata[banquet_event_date]', String(beo.function_date || ''));
    params.set('metadata[banquet_amount]', String(amount));
    params.set('metadata[banquet_total]', String(round2(beo.totals?.total)));
    const email = String(payload.email || '').trim();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) params.set('customer_email', email);
    params.set('success_url', `${appUrl}/banquet-events?banquet_paid=${encodeURIComponent(beoId)}`);
    params.set('cancel_url', `${appUrl}/banquet-events`);

    const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
      signal: AbortSignal.timeout(15000),
    });
    if (!stripeRes.ok) {
      const errText = await stripeRes.text();
      console.error('banquetPaymentLink: stripe session failed', stripeRes.status, errText);
      return Response.json({ error: 'Could not create the payment link.' }, { status: 502 });
    }
    const session = await stripeRes.json();
    if (!session?.url) {
      console.error('banquetPaymentLink: stripe returned no url', session);
      return Response.json({ error: 'Could not create the payment link.' }, { status: 502 });
    }

    return Response.json({ url: session.url, amount, balance_due: balance });
  } catch (error) {
    console.error('banquetPaymentLink: unhandled error', (error as Error).message);
    return Response.json({ error: 'Server error', detail: (error as Error).message }, { status: 500 });
  }
}