// Daily review-request texts — base44/functions/dailyReviewRequests/entry.ts
//
// Runs every morning at 11am (America/Chicago) against yesterday's completed
// reservations and texts each guest who agreed to texts a link to leave a
// review. One ask per guest, ever, and never after a STOP: sendSms checks the
// opt-out table before every send.
//
// The link comes from Settings → Review Link. While it is empty nothing sends.

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { sendSms } from '../../shared/sendSms.js';
import { businessDay } from '../../shared/revenueReport.js';

const CALLBACK = '901-213-8085';

function yesterdayOf(today) {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Sign in required' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });

    const db = base44.asServiceRole;
    const settingsList = await db.entities.AppSettings.list();
    const reviewLink = String(settingsList[0]?.review_link || '').trim();
    if (!reviewLink) {
      console.log('dailyReviewRequests: no review link configured — nothing sent');
      return Response.json({ sent: 0, reason: 'No review link set under Settings → Review Link' });
    }

    const accountSid = secrets.get('TWILIO_ACCOUNT_SID');
    const authToken = secrets.get('TWILIO_AUTH_TOKEN');
    const fromNumber = secrets.get('TWILIO_FROM_NUMBER');
    if (!accountSid || !authToken || !fromNumber) {
      return Response.json({ error: 'SMS is not configured for this app.' }, { status: 500 });
    }

    const date = yesterdayOf(businessDay(new Date()));
    const guests = await db.entities.Reservation.filter({
      date,
      status: 'Completed',
      sms_opt_in: true,
    });

    let sent = 0;
    const skipped = [];
    const askedEmails = new Set();

    for (const reservation of guests) {
      if (!reservation.phone) { skipped.push({ id: reservation.id, reason: 'no phone' }); continue; }
      if (reservation.review_request_sent_at) { skipped.push({ id: reservation.id, reason: 'already asked' }); continue; }

      // Once per guest: if any other visit already asked this email, leave it.
      const email = String(reservation.email || '').toLowerCase();
      if (email && !askedEmails.has(email)) {
        const prior = await db.entities.Reservation.filter({ email: reservation.email });
        askedEmails.add(email);
        if (prior.some((r) => r.review_request_sent_at)) {
          skipped.push({ id: reservation.id, reason: 'guest already asked' });
          continue;
        }
      } else if (email && askedEmails.has(email)) {
        skipped.push({ id: reservation.id, reason: 'guest already asked' });
        continue;
      }

      const firstName = String(reservation.guest_name || '').split(' ')[0] || 'there';
      try {
        const res = await sendSms({
          to: reservation.phone,
          body: `JTAP Kitchen: Thanks for dining with us, ${firstName}! How was your visit? Leave a quick review: ${reviewLink} Questions? Call ${CALLBACK}. Reply STOP to opt out.`,
          accountSid, authToken, fromNumber, base44,
        });
        if (res?.opted_out) {
          skipped.push({ id: reservation.id, reason: 'opted out' });
          continue;
        }
        await db.entities.Reservation.update(reservation.id, {
          review_request_sent_at: new Date().toISOString(),
        });
        sent += 1;
      } catch (smsErr) {
        console.error('dailyReviewRequests: send failed', { id: reservation.id, message: smsErr.message });
        skipped.push({ id: reservation.id, reason: 'send failed' });
      }
    }

    return Response.json({ date, guests: guests.length, sent, skipped });
  } catch (error) {
    console.error('dailyReviewRequests error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}