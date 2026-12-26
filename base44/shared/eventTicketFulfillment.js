// Fulfillment for a paid event ticket: confirm the held reservation and email the guest.
// The seats were already held (decremented) by submitEventBooking, so there is no
// overbooking race here. Idempotent: only acts while the reservation is "Pending Payment".

import { sendTransactionalEmail } from "./sendTransactionalEmail.js";
import { esc } from "./escapeHtml.js";

function fmtEventDate(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

// "19:00" → "7:00 PM", so ticket emails read 7:00 PM – 1:00 AM.
function fmtEventTime(time) {
  if (!time) return "";
  const parts = String(time).split(":");
  const hour = parseInt(parts[0], 10);
  if (Number.isNaN(hour)) return String(time);
  const minute = parts[1] || "00";
  const ampm = hour >= 12 ? "PM" : "AM";
  const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
  return `${displayHour}:${minute} ${ampm}`;
}

export async function fulfillEventTicket(base44, db, reservationId) {
  const reservation = await db.entities.Reservation.get(reservationId);
  if (!reservation) throw new Error(`Reservation ${reservationId} not found`);
  if (reservation.status !== "Pending Payment") {
    return { applied: false, reason: `already ${reservation.status}` };
  }

  let eventTitle = "Special Event";
  if (reservation.event_id) {
    try {
      const evt = await db.entities.Event.get(reservation.event_id);
      if (evt?.title) eventTitle = evt.title;
    } catch (lookupErr) {
      console.error("eventTicketFulfillment: event lookup failed", lookupErr?.message);
    }
  }

  await db.entities.Reservation.update(reservationId, { status: "Confirmed" });

  try {
    await sendEventConfirmationEmail(base44, reservation, eventTitle);
  } catch (mailErr) {
    console.error("eventTicketFulfillment: confirmation email failed", mailErr?.message);
  }

  return { applied: true, eventTitle };
}

async function sendEventConfirmationEmail(base44, reservation, eventTitle) {
  const confirmationNo = (reservation.id || "").substring(0, 8).toUpperCase();
  const partyLabel = `${reservation.party_size} guest${reservation.party_size !== 1 ? "s" : ""}`;
  const subject = `Event Booking Confirmed — ${eventTitle}`;
  const body = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:32px;text-align:center;">
      <h1 style="color:#C89B4F;font-size:24px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1>
      <p style="color:#999;font-size:13px;margin:8px 0 0;letter-spacing:2px;text-transform:uppercase;">Event Booking Confirmed</p>
    </div>
    <div style="padding:40px 36px;">
      <h2 style="font-size:22px;margin:0 0 8px;">Hi ${esc(reservation.guest_name)},</h2>
      <p style="color:#555;line-height:1.7;margin:0 0 24px;">Your booking for <strong>${esc(eventTitle)}</strong> is confirmed. We're excited to welcome you!</p>
      <div style="background:#f5f3f0;border-radius:12px;padding:20px;margin:0 0 28px;">
        <p style="margin:0 0 8px;font-size:14px;"><strong>Event:</strong> ${esc(eventTitle)}</p>
        <p style="margin:0 0 8px;font-size:14px;"><strong>Date:</strong> ${fmtEventDate(reservation.date)}</p>
        <p style="margin:0 0 8px;font-size:14px;"><strong>Time:</strong> ${esc(reservation.time || "")}</p>
        <p style="margin:0;font-size:14px;"><strong>Party size:</strong> ${partyLabel}</p>
        <p style="margin:12px 0 0;font-size:13px;color:#777;font-family:monospace;"><strong>Confirmation #:</strong> ${confirmationNo}</p>
      </div>
      <p style="color:#999;font-size:12px;line-height:1.6;margin:0;border-top:1px solid #eee;padding-top:16px;">JTAP Kitchen &middot; Memphis, TN &middot; info@jtapkitchen.com &middot; 901-554-4431</p>
    </div>
  </div>
</body></html>`;
  await sendTransactionalEmail(base44, { to: reservation.email, subject, body, from_name: "JTAP Kitchen" });
}

// Fulfillment for a paid RSVP ticket on a promotion (event share link).
// Idempotent: only acts while the invite's payment_status is not "Paid".
export async function fulfillEventRsvpTicket(base44, db, inviteId, paymentRef) {
  const invite = await db.entities.EventInvite.get(inviteId).catch(() => null);
  if (!invite) throw new Error(`EventInvite ${inviteId} not found`);
  if (invite.payment_status === "Paid") {
    return { applied: false, reason: "already paid" };
  }

  const promotion = await db.entities.EventPromotion.get(invite.promotion_id).catch(() => null);
  const eventTitle = promotion?.title || invite.promotion_title || "Special Event";
  const perGuest = Math.max(0, Number(promotion?.price_per_guest || 0) - Number(invite.discount_amount || 0));
  const partySize = Number(invite.party_size) || 1;
  const amountPaid = Math.round(perGuest * partySize * 100) / 100;

  await db.entities.EventInvite.update(inviteId, {
    payment_status: "Paid",
    amount_paid: amountPaid,
    stripe_payment_id: paymentRef || "",
    paid_at: new Date().toISOString(),
  });

  try {
    await sendRsvpTicketConfirmationEmail(base44, invite, promotion, eventTitle, amountPaid);
  } catch (mailErr) {
    console.error("eventTicketFulfillment: RSVP ticket confirmation email failed", mailErr?.message);
  }

  return { applied: true, eventTitle };
}

async function sendRsvpTicketConfirmationEmail(base44, invite, promotion, eventTitle, amountPaid) {
  const confirmationNo = (invite.id || "").substring(0, 8).toUpperCase();
  const partyLabel = `${invite.party_size || 1} ticket${(invite.party_size || 1) !== 1 ? "s" : ""}`;
  const subject = `Your tickets are confirmed — ${eventTitle}`;
  const body = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:32px;text-align:center;">
      <h1 style="color:#C89B4F;font-size:24px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1>
      <p style="color:#999;font-size:13px;margin:8px 0 0;letter-spacing:2px;text-transform:uppercase;">Tickets Confirmed</p>
    </div>
    <div style="padding:40px 36px;">
      <h2 style="font-size:22px;margin:0 0 8px;">Hi ${esc(invite.guest_name)},</h2>
      <p style="color:#555;line-height:1.7;margin:0 0 24px;">Your payment was received and your tickets for <strong>${esc(eventTitle)}</strong> are confirmed. We can't wait to celebrate with you!</p>
      <div style="background:#f5f3f0;border-radius:12px;padding:20px;margin:0 0 28px;">
        <p style="margin:0 0 8px;font-size:14px;"><strong>Event:</strong> ${esc(eventTitle)}</p>
        <p style="margin:0 0 8px;font-size:14px;"><strong>Date:</strong> ${fmtEventDate(promotion?.date || "")}</p>
        <p style="margin:0 0 8px;font-size:14px;"><strong>Time:</strong> ${esc(fmtEventTime(promotion?.time))}${promotion?.end_time ? ` – ${esc(fmtEventTime(promotion.end_time))}` : ""}</p>
        <p style="margin:0 0 8px;font-size:14px;"><strong>Tickets:</strong> ${partyLabel}</p>
        <p style="margin:0;font-size:14px;"><strong>Amount paid:</strong> $${Number(amountPaid).toFixed(2)}</p>
        <p style="margin:12px 0 0;font-size:13px;color:#777;font-family:monospace;"><strong>Confirmation #:</strong> ${confirmationNo}</p>
      </div>
      <p style="color:#999;font-size:12px;line-height:1.6;margin:0;border-top:1px solid #eee;padding-top:16px;">JTAP Kitchen &middot; Memphis, TN &middot; info@jtapkitchen.com &middot; 901-213-8085</p>
    </div>
  </div>
</body></html>`;
  await sendTransactionalEmail(base44, { to: invite.guest_email, subject, body, from_name: "JTAP Kitchen" });
}