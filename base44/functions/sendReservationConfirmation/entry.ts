import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { sendTransactionalEmail } from '../../shared/sendTransactionalEmail.js';
import { notifyAdmins } from '../../shared/notifyAdmins.js';
import { secrets } from 'base44:runtime';
import { sendSms } from '../../shared/sendSms.js';
import { getAllowedOrigin } from '../../shared/allowedOrigins.js';
import { base64FromUtf8 } from '../../shared/base64.js';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Build a .ics calendar file for a confirmed reservation so guests can
// one-tap-add it to their phone calendar. Returns null when the date/time
// can't be parsed (no attachment in that case). 90-min default duration.
function reservationIcs(r) {
  const pad = (n) => String(n).padStart(2, '0');
  const parseMin = (time) => {
    if (!time) return null;
    const s = String(time).trim().toUpperCase();
    const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
    if (m12) {
      let h = parseInt(m12[1], 10);
      if (m12[3] === 'PM' && h !== 12) h += 12;
      if (m12[3] === 'AM' && h === 12) h = 0;
      return h * 60 + parseInt(m12[2], 10);
    }
    const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
    if (m24) return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
    return null;
  };
  const date = (r.date || '').replace(/-/g, '');
  const startMin = parseMin(r.time);
  if (!date || startMin === null) return null;
  const fmt = (min) => `${date}T${pad(Math.floor(min / 60))}${pad(min % 60)}00`;
  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const escIcs = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//JTAP Kitchen//Reservation//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${r.id || date}-${Date.now()}@jtapkitchen.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${fmt(startMin)}`,
    `DTEND:${fmt(startMin + 90)}`,
    `SUMMARY:${escIcs('JTAP Kitchen Reservation')}`,
    `LOCATION:${escIcs('JTAP Kitchen — Memphis, TN')}`,
    `DESCRIPTION:${escIcs(`Reservation for ${r.party_size} guest(s). Confirmation #${(r.id || '').substring(0, 8).toUpperCase()}`)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.join('\r\n');
}

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  let reservation;
  try {
    const body = await req.json().catch(() => ({}));
    const event = body.event || {};

    const entityId = body.entity_id || event.entity_id;
    const force = !!body.force;

    // Two invocation modes, both admin-only:
    //  1. Workflow — passes entity_id; the workflow runs as its creator, an admin.
    //  2. Manual admin — passes inline reservation data (no entity_id).
    // Requiring an admin on both stops a stranger who learns a reservation id
    // from emailing that guest. The one-time flag still applies on top.
    if (entityId) {
      if (event.type && event.type !== 'create') return Response.json({ skipped: true });
      let user;
      try { user = await base44.auth.me(); } catch (_) { user = null; }
      if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
      if (user.role !== 'admin') {
        return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
      }
      reservation = await base44.asServiceRole.entities.Reservation.get(entityId);
      if (!reservation) return Response.json({ error: 'Reservation not found' }, { status: 404 });
      if (reservation.confirmation_email_sent_at && !force) {
        return Response.json({ skipped: true, reason: 'confirmation email already sent' });
      }
    } else {
      let user;
      try { user = await base44.auth.me(); } catch (_) { user = null; }
      if (!user || user.role !== 'admin') {
        return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
      }
      reservation = body.data;
      if (!reservation) return Response.json({ error: 'Missing reservation data' }, { status: 400 });
    }

    // Paid event seats are held as "Pending Payment" — don't email until payment confirms.
    if (reservation.status === 'Pending Payment') {
      return Response.json({ skipped: true });
    }

    if (!reservation.email || !reservation.guest_name) {
      return Response.json({ error: 'Missing email or name' }, { status: 400 });
    }

    const origin = getAllowedOrigin(req);
    const isEventBooking = reservation.special_requests?.startsWith('[Event:');
    const dateObj = new Date(reservation.date);
    const formattedDate = dateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const firstName = (reservation.guest_name || '').split(' ')[0] || 'there';
    const bringFriendUrl = reservation.confirm_token ? `${origin}/book?ref_reservation=${encodeURIComponent(reservation.confirm_token)}` : null;

    // SMS confirmation — only when the guest opted in and Twilio is configured.
    // Non-blocking: email already sent. Failures notify admins but don't fail the request.
    const maybeSendSms = async (smsBody) => {
      if (!reservation.sms_opt_in || !reservation.phone) return false;
      const accountSid = secrets.get('TWILIO_ACCOUNT_SID');
      const authToken = secrets.get('TWILIO_AUTH_TOKEN');
      const fromNumber = secrets.get('TWILIO_FROM_NUMBER');
      if (!accountSid || !authToken || !fromNumber) return false;
      try {
        const smsRes = await sendSms({ to: reservation.phone, body: smsBody, accountSid, authToken, fromNumber, base44 });
        if (smsRes?.opted_out) return false;
        await base44.asServiceRole.entities.Reservation.update(reservation.id, { sms_sent_at: new Date().toISOString() });
        return true;
      } catch (err) {
        await notifyAdmins(base44, {
          subject: 'Reservation SMS confirmation failed',
          body: `Could not text ${esc(reservation.guest_name)} (${esc(reservation.phone)}):<br>${esc(err.message)}`,
        }).catch(() => {});
        return false;
      }
    };

    // Regular reservations still pending confirmation: send a "please confirm" RSVP email.
    // Auto-confirmed reservations (status === 'Confirmed') skip this and get a confirmation email below.
    if (!isEventBooking && reservation.confirm_token && reservation.status === 'Pending') {
      const rsvpUrl = `${origin}/reserve/${reservation.confirm_token}`;
      const subject = `Please Confirm Your Reservation — ${formattedDate}`;
      const body_html = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:32px;text-align:center;">
      <h1 style="color:#C89B4F;font-size:28px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1>
      <p style="color:#999;font-size:13px;margin:8px 0 0;letter-spacing:2px;text-transform:uppercase;">Confirm Your Reservation</p>
    </div>
    <div style="padding:40px 36px;">
      <h2 style="font-size:22px;margin:0 0 8px;">Hi ${esc(reservation.guest_name)},</h2>
      <p style="color:#555;line-height:1.7;margin:0 0 24px;">Thank you for requesting a table at JTAP Kitchen. Please confirm your reservation below so we can hold your table.</p>
      <div style="background:#f5f3f0;border-radius:12px;padding:20px;margin:0 0 28px;">
        <p style="margin:0 0 8px;font-size:14px;"><strong>Date:</strong> ${formattedDate}</p>
        <p style="margin:0 0 8px;font-size:14px;"><strong>Time:</strong> ${reservation.time}</p>
        <p style="margin:0;font-size:14px;"><strong>Party size:</strong> ${reservation.party_size} guest${reservation.party_size !== 1 ? 's' : ''}</p>
        ${reservation.special_requests ? `<p style="margin:12px 0 0;font-size:13px;color:#777;font-style:italic;"><strong>Requests:</strong> ${esc(reservation.special_requests)}</p>` : ''}
      </div>
      <div style="text-align:center;margin-bottom:28px;">
        <a href="${rsvpUrl}" style="display:inline-block;background:#C89B4F;color:#fff;text-decoration:none;padding:14px 40px;border-radius:50px;font-family:Inter,sans-serif;font-size:15px;font-weight:600;">Confirm Your Reservation &rarr;</a>
      </div>
      <p style="color:#999;font-size:12px;line-height:1.6;margin:0;border-top:1px solid #eee;padding-top:16px;">Can't make it? You can cancel through the link above. JTAP Kitchen &middot; Memphis, TN &middot; info@jtapkitchen.com &middot; 901-554-4431</p>
    </div>
  </div>
</body></html>`;
      await sendTransactionalEmail(base44, { to: reservation.email, subject, body: body_html, from_name: 'JTAP Kitchen' });
      // Admin notification
      await sendTransactionalEmail(base44, {
        to: 'info@jtapkitchen.com',
        subject: `New Reservation — ${reservation.guest_name}, ${formattedDate} at ${reservation.time}`,
        body: `New reservation request:<br><br><strong>${esc(reservation.guest_name)}</strong> (${esc(reservation.email)})<br>Phone: ${esc(reservation.phone || 'N/A')}<br>Date: ${formattedDate}<br>Time: ${reservation.time}<br>Party: ${reservation.party_size}<br>Requests: ${esc(reservation.special_requests || 'None')}<br><br><a href="${rsvpUrl}">View reservation</a>`,
        from_name: 'JTAP Kitchen Reservations',
      }).catch(() => {});
      await maybeSendSms(`JTAP Kitchen: Hi ${firstName}, we received your reservation request for ${formattedDate} at ${reservation.time}, party of ${reservation.party_size}. Check your email to confirm. Questions? Call 901-213-8085. Reply STOP to opt out.`);
      if (reservation.id) {
        await base44.asServiceRole.entities.Reservation.update(reservation.id, { confirmation_email_sent_at: new Date().toISOString() }).catch(() => {});
      }
      return Response.json({ sent: true, email: reservation.email, type: 'rsvp_confirm' });
    }

    // Deposit / guarantee section: show what was paid, or link to the guest's
    // reservation page to make the Reservation Guarantee payment.
    const settingsRows = await base44.asServiceRole.entities.AppSettings.list();
    const st = settingsRows[0] || {};
    const depositPaid = reservation.deposit_status === 'Paid';
    const paidAmount = Number(reservation.amount_paid) || 0;
    const recordedDue = Number(reservation.deposit_amount) || 0;
    const perGuest = Number(st.reservation_deposit_amount) || 10;
    const minParty = Number(st.reservation_deposit_min_party_size) || 4;
    const partySize = Number(reservation.party_size) || 0;
    const guaranteeApplies = st.reservation_deposit_enabled === true && partySize >= minParty;
    const reserveUrl = reservation.confirm_token ? `${origin}/reserve/${reservation.confirm_token}` : null;
    const money = (n) => `$${Number(n).toFixed(2)}`;
    let depositHtml = '';
    if (!isEventBooking && depositPaid) {
      const paid = paidAmount || recordedDue;
      if (paid > 0) {
        depositHtml = `<div style="background:#f0f7f0;border:1px solid #cfe3cf;border-radius:10px;padding:18px 20px;margin:20px 0;">
          <p style="margin:0 0 4px;font-size:12px;color:#5a7a5a;text-transform:uppercase;letter-spacing:1px;">Reservation Deposit</p>
          <p style="margin:0;font-size:16px;font-weight:bold;color:#1a1a1a;">Deposit paid: ${money(paid)}</p>
        </div>`;
      }
    } else if (!isEventBooking && recordedDue > 0 && reserveUrl) {
      depositHtml = `<div style="background:#f5f0e6;border:1px solid #C89B4F;border-radius:10px;padding:22px;margin:24px 0;text-align:center;">
        <p style="margin:0 0 6px;font-size:15px;font-weight:bold;color:#1a1a1a;">Reservation Payment Due</p>
        <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#666;">The amount due for your reservation is <strong>${money(recordedDue)}</strong>.</p>
        <a href="${reserveUrl}" style="display:inline-block;background:#C89B4F;color:#fff;text-decoration:none;padding:12px 32px;border-radius:50px;font-family:Inter,sans-serif;font-size:14px;font-weight:600;">Pay ${money(recordedDue)} &rarr;</a>
      </div>`;
    } else if (!isEventBooking && guaranteeApplies && reserveUrl) {
      const guarantee = Math.round(perGuest * partySize * 100) / 100;
      depositHtml = `<div style="background:#f5f0e6;border:1px solid #C89B4F;border-radius:10px;padding:22px;margin:24px 0;text-align:center;">
        <p style="margin:0 0 6px;font-size:15px;font-weight:bold;color:#1a1a1a;">Guarantee Your Reservation</p>
        <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#666;">Your table is confirmed. Add a refundable ${money(guarantee)} guarantee deposit (${money(perGuest)} per guest for ${partySize} guests) to guarantee it.</p>
        <a href="${reserveUrl}" style="display:inline-block;background:#C89B4F;color:#fff;text-decoration:none;padding:12px 32px;border-radius:50px;font-family:Inter,sans-serif;font-size:14px;font-weight:600;">Make Reservation Guarantee Payment &rarr;</a>
      </div>`;
    }

    // Event bookings or legacy reservations: original confirmation email
    const subject = isEventBooking
      ? `Event Booking Confirmation - ${reservation.date}`
      : `Reservation Confirmation - ${formattedDate}`;

    const body_html = `
      <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; color: #1a1a1a;">
        <div style="background: linear-gradient(135deg, #C89B4F 0%, #A67C3F 100%); padding: 40px 20px; text-align: center; border-radius: 12px 12px 0 0;">
          <h1 style="margin: 0; color: white; font-size: 24px;">
            ${isEventBooking ? '🎉 Event Booking Confirmed!' : '🍽️ Reservation Confirmed!'}
          </h1>
        </div>
        <div style="background: #f9f9f9; padding: 40px 20px; border-radius: 0 0 12px 12px;">
          <p style="margin: 0 0 20px; font-size: 16px;">Hi <strong>${esc(reservation.guest_name)}</strong>,</p>
          <p style="margin: 0 0 30px; font-size: 14px; line-height: 1.6; color: #666;">
            ${isEventBooking ? 'Thank you for booking our special event! We\'re excited to welcome you.' : 'Thank you for your reservation! We look forward to hosting you.'}
          </p>
          <div style="background: white; border: 1px solid #e0e0e0; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
            <h2 style="margin: 0 0 15px; font-size: 14px; color: #999; text-transform: uppercase; letter-spacing: 1px;">Reservation Details</h2>
            <div style="margin-bottom: 12px;">
              <p style="margin: 0 0 5px; font-size: 12px; color: #999; text-transform: uppercase;">Date & Time</p>
              <p style="margin: 0; font-size: 16px; font-weight: bold;">${formattedDate} at ${reservation.time}</p>
            </div>
            <div style="margin-bottom: 12px;">
              <p style="margin: 0 0 5px; font-size: 12px; color: #999; text-transform: uppercase;">Party Size</p>
              <p style="margin: 0; font-size: 16px; font-weight: bold;">${reservation.party_size} guest${reservation.party_size !== 1 ? 's' : ''}</p>
            </div>
            <div>
              <p style="margin: 0 0 5px; font-size: 12px; color: #999; text-transform: uppercase;">Confirmation Number</p>
              <p style="margin: 0; font-size: 16px; font-weight: bold; font-family: monospace;">${reservation.id.substring(0, 8).toUpperCase()}</p>
            </div>
            ${reservation.special_requests ? `
              <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid #e0e0e0;">
                <p style="margin: 0 0 5px; font-size: 12px; color: #999; text-transform: uppercase;">Special Requests</p>
                <p style="margin: 0; font-size: 14px; font-style: italic;">${esc(reservation.special_requests)}</p>
              </div>` : ''}
          </div>
          ${depositHtml}
          ${bringFriendUrl ? `
          <div style="background:#f5f0e6;border:1px solid #C89B4F;border-radius:10px;padding:22px;margin:24px 0;text-align:center;">
            <p style="margin:0 0 6px;font-size:15px;font-weight:bold;color:#1a1a1a;">Bring a Friend 🍽️</p>
            <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#666;">Know someone who should join you? Send them a link to reserve their own seat tonight.</p>
            <a href="${bringFriendUrl}" style="display:inline-block;background:#C89B4F;color:#fff;text-decoration:none;padding:12px 32px;border-radius:50px;font-family:Inter,sans-serif;font-size:14px;font-weight:600;">Invite a Friend &rarr;</a>
          </div>` : ''}
          <p style="margin: 0 0 10px; font-size: 14px; color: #666;">If you need to cancel or modify your reservation, please contact us as soon as possible.</p>
          <p style="margin: 20px 0 0; font-size: 12px; color: #999; text-align: center; border-top: 1px solid #e0e0e0; padding-top: 20px;">© JTAP Kitchen. All rights reserved.</p>
        </div>
      </div>
    `;

    const icsString = reservationIcs(reservation);
    const icsAttach = icsString ? [{ filename: 'jtap-reservation.ics', content: base64FromUtf8(icsString) }] : undefined;
    await sendTransactionalEmail(base44, {
      to: reservation.email,
      subject: subject,
      body: body_html,
      from_name: 'JTAP Kitchen',
      attachments: icsAttach,
    });
    // Admin notification
    await sendTransactionalEmail(base44, {
      to: 'info@jtapkitchen.com',
      subject: `New Reservation — ${reservation.guest_name}, ${formattedDate} at ${reservation.time}`,
      body: `New reservation:<br><br><strong>${esc(reservation.guest_name)}</strong> (${esc(reservation.email)})<br>Phone: ${esc(reservation.phone || 'N/A')}<br>Date: ${formattedDate}<br>Time: ${reservation.time}<br>Party: ${reservation.party_size}<br>Requests: ${esc(reservation.special_requests || 'None')}`,
      from_name: 'JTAP Kitchen Reservations',
    }).catch(() => {});

    await maybeSendSms(`JTAP Kitchen: Hi ${firstName}, your reservation (party of ${reservation.party_size}) on ${formattedDate} at ${reservation.time} is confirmed! We can't wait to host you. Questions? Call 901-213-8085. Reply STOP to opt out.`);
    if (reservation.id) {
      await base44.asServiceRole.entities.Reservation.update(reservation.id, { confirmation_email_sent_at: new Date().toISOString() }).catch(() => {});
    }
    return Response.json({ sent: true, email: reservation.email });
  } catch (error) {
    await notifyAdmins(base44, {
      subject: 'Reservation confirmation email failed',
      body: `A reservation confirmation email could not be sent.<br><br><strong>Error:</strong> ${error.message}<br><strong>Guest:</strong> ${reservation?.guest_name || 'unknown'} (${reservation?.email || 'n/a'})<br><strong>Time:</strong> ${new Date().toISOString()}<br><br>Please follow up with the guest directly.`,
    }).catch(() => {});
    return Response.json({ error: error.message }, { status: 500 });
  }
});