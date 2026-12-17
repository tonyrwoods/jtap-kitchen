import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { sendTransactionalEmail } from '../../shared/sendTransactionalEmail.js';
import { secrets } from 'base44:runtime';
import { sendSms } from '../../shared/sendSms.js';

// System-triggered by the "Waitlist Notify on Cancellation" workflow when a
// Reservation is cancelled. No user session is available, so entity access and
// email dispatch use the service role.
//
// When a SAME-DAY reservation cancels, the freed table is offered to the next
// waiting walk-in party (FIFO) whose size fits the table. That party is emailed
// and moved to "Table Ready".

function todayInChicago() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
}

// One-time guard: the workflow has no user session (reservations are
// cancelled by guests via a token link or by admins), so there is no auth
// check. The waitlist_notified_at flag on the cancelled reservation ensures
// each cancellation triggers at most one waitlist notification, so an
// unauthenticated caller can't replay a cancellation to drain the waitlist.

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // The cancellation workflow calls this as its creator, an admin. Requiring
    // an admin stops a stranger who learns a reservation id from texting and
    // emailing a waiting guest. The one-time flag still applies on top.
    let user;
    try { user = await base44.auth.me(); } catch (_) { user = null; }
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const { reservation_id } = body;
    if (!reservation_id) {
      return Response.json({ error: 'reservation_id is required' }, { status: 400 });
    }

    let reservation;
    try {
      reservation = await base44.asServiceRole.entities.Reservation.get(reservation_id);
    } catch (_) {
      reservation = null;
    }
    if (!reservation) return Response.json({ error: 'Reservation not found' }, { status: 404 });
    if (reservation.status !== 'Cancelled') return Response.json({ skipped: 'Reservation not cancelled' });

    const today = todayInChicago();
    if (reservation.date !== today) {
      return Response.json({ skipped: 'Not a same-day cancellation', reservation_date: reservation.date, today });
    }
    if (reservation.waitlist_notified_at) {
      return Response.json({ skipped: 'Waitlist already notified for this cancellation' });
    }

    const waiting = await base44.asServiceRole.entities.Waitlist.filter({ status: 'Waiting' });
    // FIFO — earliest added first.
    const sorted = waiting
      .filter((w) => w.added_at)
      .sort((a, b) => new Date(a.added_at).getTime() - new Date(b.added_at).getTime());

    const freedSeats = Number(reservation.party_size) || 0;
    // Seat the first waiting party that fits the freed table.
    const match = sorted.find(
      (w) => Number(w.party_size) > 0 && Number(w.party_size) <= freedSeats
    );

    if (!match) {
      return Response.json({ notified: 0, message: 'No waiting party fits the freed table' });
    }

    const partySize = Number(match.party_size) || 1;
    await sendTransactionalEmail(base44, {
      to: match.email,
      subject: 'Your Table at JTAP Kitchen is Ready!',
      body: `Hello ${match.guest_name},\n\nGreat news! A table has just opened up at JTAP Kitchen and you're next in line.\n\nPlease check in with the host within 10 minutes to claim your table for your party of ${partySize}.\n\nWe can't wait to host you!\n\n— The JTAP Kitchen Team`,
    });

    // Text the waiting guest only when the host recorded consent (sms_opt_in)
    // while adding them. A number alone is never treated as consent. Non-blocking
    // so a Twilio failure can't keep the waitlist record from being marked ready.
    if (match.phone && match.sms_opt_in) {
      const accountSid = secrets.get('TWILIO_ACCOUNT_SID');
      const authToken = secrets.get('TWILIO_AUTH_TOKEN');
      const fromNumber = secrets.get('TWILIO_FROM_NUMBER');
      if (accountSid && authToken && fromNumber) {
        const firstName = (match.guest_name || '').split(' ')[0] || 'there';
        try {
          await sendSms({
            to: match.phone,
            body: `JTAP Kitchen: Hi ${firstName}, a table just opened up for your party of ${partySize}! Please check in with the host within 10 minutes. See you soon! 901-213-8085. Reply STOP to opt out.`,
            accountSid, authToken, fromNumber, base44,
          });
        } catch (smsErr) {
          console.error('Waitlist table-ready SMS failed:', smsErr.message);
        }
      }
    }

    await base44.asServiceRole.entities.Waitlist.update(match.id, {
      status: 'Table Ready',
      notification_sent: true,
      notified_at: new Date().toISOString(),
    });

    await base44.asServiceRole.entities.Reservation.update(reservation.id, {
      waitlist_notified_at: new Date().toISOString(),
    }).catch(() => {});

    return Response.json({ notified: 1, guest: match.guest_name, party_size: partySize });
  } catch (error) {
    console.error('notifyWaitlistOnAvailability error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});