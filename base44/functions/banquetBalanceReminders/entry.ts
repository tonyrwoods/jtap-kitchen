import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { sendEmailViaGmail } from '../../shared/sendEmailViaGmail.js';
import {
  round2,
  money,
  esc,
  chicagoToday,
  daysBetween,
  isoDate,
  fetchLedgerEvents,
  createStripeBanquetLink,
  upsertBanquetPayment,
} from '../../shared/banquetPayments.js';

// Daily balance reminders for banquets that still owe money: one at the
// guarantee deadline and one a week before the event. Each reminder carries a
// fresh payment link for the outstanding balance, and is recorded on the event
// so the same reminder is never sent twice.
function resolveAppUrl(req: Request) {
  return req.headers.get('x-base44-app-url') || Deno.env.get('APP_URL') || '';
}

function reminderEmail({ firstName, eventName, functionDate, beoNumber, balance, url, guarantee }) {
  return `
<div style="font-family:Inter,Arial,sans-serif;color:#1c1a17;line-height:1.6;max-width:600px">
  <div style="background:#c48931;color:#000;padding:20px 28px;border-radius:24px 24px 0 0">
    <p style="margin:0;font-size:18px;font-weight:700">JTAP Kitchen</p>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:0;border-radius:0 0 24px 24px;padding:28px">
    <p>Hi ${esc(firstName)},</p>
    <p>A quick reminder about the balance on your banquet${eventName ? `, <strong>${esc(eventName)}</strong>` : ''}${functionDate ? ` on <strong>${esc(functionDate)}</strong>` : ''}${beoNumber ? ` (${esc(beoNumber)})` : ''}.</p>
    <p style="font-size:22px;font-weight:700;margin:20px 0 4px">${money(balance)}</p>
    <p style="margin:0 0 20px;color:#78736d;font-size:14px">Outstanding balance</p>
    ${guarantee ? '<p style="font-size:14px">Your guaranteed guest count is due now, and the deposit holds your date.</p>' : ''}
    <p style="margin:24px 0">
      <a href="${url}" style="display:inline-block;background:#c48931;color:#000;padding:14px 28px;border-radius:24px;text-decoration:none;font-weight:700">Pay ${money(balance)} securely</a>
    </p>
    <p style="font-size:14px;color:#78736d">Questions? Call us at 901-213-8085.</p>
  </div>
</div>`;
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const apiKey = secrets.get('JTAP_KITCHEN_API_KEY');
    const stripeSecret = secrets.get('STRIPE_SECRET_KEY');
    const appUrl = resolveAppUrl(req);
    if (!apiKey || !stripeSecret || !appUrl) {
      console.error('banquetBalanceReminders: configuration missing');
      return Response.json({ error: 'Payments not configured' }, { status: 500 });
    }

    const today = chicagoToday();
    const events = await fetchLedgerEvents(apiKey, today, isoDate(new Date(Date.now() + 60 * 86400000)));
    const sent = [];

    for (const beo of events) {
      const balance = round2(beo.totals?.balance_due);
      const email = String(beo.client_email || '').trim();
      if (!(balance >= 0.5) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) continue;

      const eventDays = daysBetween(today, beo.function_date);
      if (eventDays === null || eventDays < 0) continue;

      const found = await base44.asServiceRole.entities.BanquetPayment.filter({ beo_id: beo.beo_id }, { limit: 1 });
      const record = (found.items || found || [])[0] || null;
      // Never chase a client who has already paid in full here, even if the
      // Ledger's balance has not caught up yet.
      if (record?.deposit_status === 'Paid') continue;
      const already = Array.isArray(record?.reminders_sent) ? record.reminders_sent : [];

      const due = [];
      const guaranteeDays = daysBetween(today, beo.guests?.guarantee_deadline);
      if (guaranteeDays !== null && guaranteeDays <= 3 && guaranteeDays >= -7 && !already.includes('guarantee')) {
        due.push('guarantee');
      }
      if (eventDays <= 7 && !already.includes('week')) due.push('week');
      if (due.length === 0) continue;

      // Never two reminders in one day, whatever the reason.
      if (record?.last_reminder_at) {
        const hours = (Date.now() - Date.parse(record.last_reminder_at)) / 3600000;
        if (hours < 24) continue;
      }

      let link;
      try {
        link = await createStripeBanquetLink({ stripeSecret, appUrl, beo, amount: balance, email });
      } catch (err) {
        console.error('banquetBalanceReminders: link failed', beo.beo_id, (err as Error).message);
        continue;
      }

      try {
        await sendEmailViaGmail(base44, {
          to: email,
          subject: `Balance reminder for your banquet — JTAP Kitchen`,
          body: reminderEmail({
            firstName: String(beo.client_name || '').split(' ')[0] || 'there',
            eventName: beo.event_name,
            functionDate: beo.function_date,
            beoNumber: beo.beo_number,
            balance,
            url: link.url,
            guarantee: due.includes('guarantee'),
          }),
        });
      } catch (mailErr) {
        console.error('banquetBalanceReminders: email failed', beo.beo_id, (mailErr as Error).message);
        continue;
      }

      try {
        await upsertBanquetPayment(base44.asServiceRole, beo, {
          reminders_sent: [...already, ...due],
          last_reminder_at: new Date().toISOString(),
          payment_link_url: link.url,
          payment_link_amount: balance,
          payment_link_status: 'Sent',
          payment_link_sent_at: new Date().toISOString(),
          payment_link_expires_at: link.expiresAt,
        });
      } catch (err) {
        console.error('banquetBalanceReminders: could not record the reminder', beo.beo_id, (err as Error).message);
      }

      sent.push({ beo_id: beo.beo_id, kinds: due, balance });
    }

    console.log('banquetBalanceReminders: done', { scanned: events.length, sent: sent.length });
    return Response.json({ success: true, scanned: events.length, sent });
  } catch (error) {
    console.error('banquetBalanceReminders: unhandled error', (error as Error).message);
    return Response.json({ error: 'Server error', detail: (error as Error).message }, { status: 500 });
  }
}