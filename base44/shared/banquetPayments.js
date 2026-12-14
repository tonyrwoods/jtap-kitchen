// Shared banquet (BEO) payment helpers used by the payment-link function, the
// staff payment recorder, the reminder job and the Stripe webhook, so every
// path records money and links the same way.

import { sendEmailViaGmail } from './sendEmailViaGmail.js';

export const LEDGER_URL = 'https://jtapledger.base44.app/functions/beoKitchenApi';

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const isoDate = (d) => d.toISOString().slice(0, 10);
export const money = (n) => `$${round2(n).toFixed(2)}`;

export const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const paymentStatusFor = (total, paid) => {
  if (!(Number(paid) > 0)) return 'Unpaid';
  if (Number(total) > 0 && Number(paid) >= Number(total) - 0.005) return 'Paid';
  return 'Partial';
};

// Today in the restaurant's own timezone, so reminders and "days out" line up
// with the dates on the BEO.
export const chicagoToday = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

export const daysBetween = (fromIso, toIso) => {
  if (!fromIso || !toIso) return null;
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${toIso}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
};

export async function fetchLedgerEvents(apiKey, from, to) {
  const res = await fetch(`${LEDGER_URL}?from=${from}&to=${to}`, {
    headers: { 'x-jtap-api-key': apiKey },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    console.error('banquetPayments: ledger list failed', res.status, (await res.text()).slice(0, 200));
    throw new Error(`Ledger request failed (${res.status})`);
  }
  const data = await res.json();
  return data.reservations || [];
}

export async function loadLedgerBeo(apiKey, beoId, functionDate) {
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(functionDate || '')
    ? new Date(`${functionDate}T12:00:00Z`)
    : new Date();
  const from = isoDate(new Date(anchor.getTime() - 366 * 86400000));
  const to = isoDate(new Date(anchor.getTime() + 2 * 86400000));
  const events = await fetchLedgerEvents(apiKey, from, to);
  return events.find((e) => e.beo_id === beoId) || null;
}

// Creates a Stripe Checkout Session for part or all of a BEO balance.
export async function createStripeBanquetLink({ stripeSecret, appUrl, beo, amount, email }) {
  const label = `JTAP Kitchen Banquet Deposit — ${beo.beo_number || beo.beo_id}`;
  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('line_items[0][price_data][currency]', 'usd');
  params.set('line_items[0][price_data][unit_amount]', String(Math.round(round2(amount) * 100)));
  params.set('line_items[0][price_data][product_data][name]', label);
  params.set('line_items[0][quantity]', '1');
  params.set('client_reference_id', beo.beo_id);
  params.set('metadata[banquet_beo_id]', beo.beo_id);
  params.set('metadata[banquet_beo_number]', String(beo.beo_number || ''));
  params.set('metadata[banquet_event_name]', String(beo.event_name || ''));
  params.set('metadata[banquet_client_name]', String(beo.client_name || ''));
  params.set('metadata[banquet_event_date]', String(beo.function_date || ''));
  params.set('metadata[banquet_amount]', String(round2(amount)));
  params.set('metadata[banquet_total]', String(round2(beo.totals?.total)));
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || '').trim())) {
    params.set('customer_email', String(email).trim());
  }
  params.set('success_url', `${appUrl}/banquet-events?banquet_paid=${encodeURIComponent(beo.beo_id)}`);
  params.set('cancel_url', `${appUrl}/banquet-events`);

  const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${stripeSecret}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    console.error('createStripeBanquetLink: stripe failed', res.status, (await res.text()).slice(0, 300));
    throw new Error('Could not create the payment link.');
  }
  const session = await res.json();
  if (!session?.url) {
    console.error('createStripeBanquetLink: stripe returned no url', session);
    throw new Error('Could not create the payment link.');
  }
  return {
    url: session.url,
    amount: round2(amount),
    expiresAt: session.expires_at
      ? new Date(session.expires_at * 1000).toISOString()
      : new Date(Date.now() + 86400000).toISOString(),
  };
}

// Posts a received payment onto the BEO in the JTAP Ledger so the Ledger's own
// balance and invoice agree with Kitchen. The Ledger's banquet API currently
// answers "Unknown action" for payments, so this returns false until it accepts
// them; the payment is always kept in Kitchen either way.
export async function postLedgerPayment({ apiKey, beoId, beoNumber, payment }) {
  if (!apiKey) return false;
  try {
    const res = await fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'x-jtap-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'payment',
        beo_id: beoId,
        beo_number: beoNumber || '',
        amount: round2(payment.amount),
        date: payment.date || chicagoToday(),
        method: payment.method || '',
        reference: payment.reference || '',
        note: payment.note || '',
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.warn(
        'postLedgerPayment: ledger did not accept the payment',
        res.status,
        (await res.text()).slice(0, 200)
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error('postLedgerPayment: ledger call failed', err.message);
    return false;
  }
}

// One BanquetPayment record per BEO, created on first use.
export async function upsertBanquetPayment(db, beo, patch) {
  // Only send the fields we actually know, so a partial caller never blanks
  // details already saved on the record.
  const identity = { beo_id: beo.beo_id };
  if (beo.beo_number) identity.beo_number = beo.beo_number;
  if (beo.event_name) identity.event_name = beo.event_name;
  if (beo.client_name) identity.client_name = beo.client_name;
  if (beo.client_email) identity.client_email = beo.client_email;
  if (beo.client_phone) identity.client_phone = beo.client_phone;
  if (beo.function_date) identity.event_date = beo.function_date;
  const guests = Number(beo.guests?.guaranteed ?? beo.guests?.expected);
  if (guests > 0) identity.guest_count = guests;
  let record = null;
  try {
    const found = await db.entities.BanquetPayment.filter({ beo_id: beo.beo_id }, { limit: 1 });
    record = (found.items || found || [])[0] || null;
  } catch (err) {
    console.error('upsertBanquetPayment: lookup failed', err.message);
  }
  if (record) {
    await db.entities.BanquetPayment.update(record.id, { ...identity, ...patch });
    return { ...record, ...identity, ...patch };
  }
  return await db.entities.BanquetPayment.create({ ...identity, ...patch });
}

// The client-facing email that carries a banquet payment link. Shared so the
// staff-sent link and the automatic one at signing read identically.
export function banquetLinkEmail({ firstName, amount, totalDue, remaining, url, eventName, functionDate, beoNumber }) {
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

// Receipt for money received on a banquet. Best effort: a mail failure never
// undoes the payment that was already recorded.
export async function sendBanquetReceipt(base44, receipt) {
  const to = String(receipt.to || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return false;
  const firstName = String(receipt.clientName || '').split(' ')[0] || 'there';
  const amount = round2(receipt.amount);
  const remaining = Math.max(0, round2(receipt.remaining));
  const body = `
<div style="font-family:Inter,Arial,sans-serif;color:#1c1a17;line-height:1.6;max-width:600px">
  <div style="background:#c48931;color:#000;padding:20px 28px;border-radius:24px 24px 0 0">
    <p style="margin:0;font-size:18px;font-weight:700">JTAP Kitchen</p>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:0;border-radius:0 0 24px 24px;padding:28px">
    <p>Hi ${esc(firstName)},</p>
    <p>Thank you — we have received your payment${receipt.eventName ? ` for <strong>${esc(receipt.eventName)}</strong>` : ''}${receipt.functionDate ? ` on <strong>${esc(receipt.functionDate)}</strong>` : ''}${receipt.beoNumber ? ` (${esc(receipt.beoNumber)})` : ''}.</p>
    <p style="font-size:22px;font-weight:700;margin:20px 0 4px">${money(amount)}</p>
    <p style="margin:0 0 16px;color:#78736d;font-size:14px">Payment received${receipt.method ? ` · ${esc(receipt.method)}` : ''}</p>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.9">
      Total due on the event: <strong>${money(receipt.total)}</strong><br>
      Paid to date: <strong>${money(receipt.paidToDate)}</strong><br>
      Remaining balance: <strong>${money(remaining)}</strong>
    </p>
    ${remaining > 0 && receipt.url ? `<p style="margin:24px 0">
      <a href="${receipt.url}" style="display:inline-block;background:#c48931;color:#000;padding:14px 28px;border-radius:24px;text-decoration:none;font-weight:700">Pay the remaining ${money(remaining)}</a>
    </p>` : ''}
    <p style="font-size:14px;color:#78736d">Keep this email as your receipt. Questions? Call us at 901-213-8085.</p>
  </div>
</div>`;
  try {
    await sendEmailViaGmail(base44, {
      to,
      subject: 'Payment received — JTAP Kitchen banquet',
      body,
    });
    return true;
  } catch (err) {
    console.error('sendBanquetReceipt: email failed', err.message);
    return false;
  }
}

export function paymentEntry({ amount, method, reference, note, source, recordedBy, ledgerSynced }) {
  return {
    date: chicagoToday(),
    amount: round2(amount),
    method: method || '',
    reference: reference || '',
    note: note || '',
    source: source || 'Staff',
    recorded_by: recordedBy || '',
    ledger_synced: Boolean(ledgerSynced),
  };
}