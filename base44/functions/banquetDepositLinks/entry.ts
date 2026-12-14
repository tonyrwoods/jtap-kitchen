import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { sendEmailViaGmail } from '../../shared/sendEmailViaGmail.js';
import {
  round2,
  money,
  chicagoToday,
  daysBetween,
  isoDate,
  fetchLedgerEvents,
  createStripeBanquetLink,
  upsertBanquetPayment,
  banquetLinkEmail,
} from '../../shared/banquetPayments.js';

// The deposit link goes out by itself as soon as a BEO is signed: nothing has
// been paid on the event yet and no link has been sent, so we create one for the
// deposit and email it to the client. The amount is the deposit the Ledger
// carries when it has one, otherwise half the contract total, never more than
// the outstanding balance. Once a link is sent the event is skipped, so the
// client is never emailed the same link twice; later balance chasing stays with
// the balance reminder job.
function resolveAppUrl(req: Request) {
  return req.headers.get('x-base44-app-url') || Deno.env.get('APP_URL') || '';
}

const emailOk = (v: unknown) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || '').trim());

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const payload = await req.json().catch(() => ({}));
    const dryRun = Boolean(payload?.dry_run);

    const apiKey = secrets.get('JTAP_KITCHEN_API_KEY');
    const stripeSecret = secrets.get('STRIPE_SECRET_KEY');
    const appUrl = resolveAppUrl(req);
    if (!apiKey || (!dryRun && (!stripeSecret || !appUrl))) {
      console.error('banquetDepositLinks: configuration missing');
      return Response.json({ error: 'Payments not configured' }, { status: 500 });
    }

    const today = chicagoToday();
    const events = await fetchLedgerEvents(apiKey, today, isoDate(new Date(Date.now() + 365 * 86400000)));
    const sent = [];
    const skipped = [];

    for (const beo of events) {
      if (beo.status !== 'signed') continue;

      const balance = round2(beo.totals?.balance_due);
      if (!(balance >= 0.5)) continue;
      if (round2(beo.billing?.deposit_paid) > 0) continue;

      const eventDays = daysBetween(today, beo.function_date);
      if (eventDays === null || eventDays < 0) continue;

      const email = String(beo.client_email || '').trim();
      if (!emailOk(email)) {
        skipped.push({ beo_id: beo.beo_id, reason: 'no client email' });
        continue;
      }

      const found = await base44.asServiceRole.entities.BanquetPayment.filter({ beo_id: beo.beo_id }, { limit: 1 });
      const record = (found.items || found || [])[0] || null;
      const linkStatus = record?.payment_link_status || 'None';
      const alreadyChased =
        ['Sent', 'Paid', 'Created'].includes(linkStatus) ||
        Boolean(record?.payment_link_sent_at) ||
        round2(record?.amount_paid) > 0 ||
        (Array.isArray(record?.payments) && record.payments.length > 0);
      if (alreadyChased) continue;

      // Deposit amount: what the Ledger says is due on booking, else half the
      // contract, and never more than what is still owed.
      const depositDue = round2(beo.billing?.deposit_due);
      const half = round2(round2(beo.totals?.total) / 2);
      const amount = Math.min(balance, depositDue >= 0.5 ? depositDue : half);
      if (!(amount >= 0.5)) continue;

      if (dryRun) {
        sent.push({ beo_id: beo.beo_id, beo_number: beo.beo_number, email, amount, dry_run: true });
        continue;
      }

      let link;
      try {
        link = await createStripeBanquetLink({ stripeSecret, appUrl, beo, amount, email });
      } catch (err) {
        console.error('banquetDepositLinks: link failed', beo.beo_id, (err as Error).message);
        continue;
      }

      try {
        await sendEmailViaGmail(base44, {
          to: email,
          subject: 'Your banquet deposit link — JTAP Kitchen',
          body: banquetLinkEmail({
            firstName: String(beo.client_name || '').split(' ')[0] || 'there',
            amount,
            totalDue: round2(beo.totals?.total),
            remaining: Math.max(0, round2(balance - amount)),
            url: link.url,
            eventName: beo.event_name,
            functionDate: beo.function_date,
            beoNumber: beo.beo_number,
          }),
        });
      } catch (mailErr) {
        console.error('banquetDepositLinks: email failed', beo.beo_id, (mailErr as Error).message);
        continue;
      }

      try {
        await upsertBanquetPayment(base44.asServiceRole, beo, {
          payment_link_url: link.url,
          payment_link_amount: amount,
          payment_link_status: 'Sent',
          payment_link_sent_at: new Date().toISOString(),
          payment_link_expires_at: link.expiresAt,
        });
      } catch (err) {
        console.error('banquetDepositLinks: could not record the link', beo.beo_id, (err as Error).message);
      }

      sent.push({ beo_id: beo.beo_id, beo_number: beo.beo_number, email, amount: money(amount) });
    }

    console.log('banquetDepositLinks: done', { scanned: events.length, sent: sent.length, dryRun });
    return Response.json({ success: true, scanned: events.length, sent, skipped });
  } catch (error) {
    console.error('banquetDepositLinks: unhandled error', (error as Error).message);
    return Response.json({ error: 'Server error', detail: (error as Error).message }, { status: 500 });
  }
}