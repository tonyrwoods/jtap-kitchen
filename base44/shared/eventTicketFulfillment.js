// Fulfillment for a paid event ticket: confirm the held reservation and email the guest.
// The seats were already held (decremented) by submitEventBooking, so there is no
// overbooking race here. Idempotent: only acts while the reservation is "Pending Payment".

import { sendTransactionalEmail } from "./sendTransactionalEmail.js";
import { esc } from "./escapeHtml.js";

function fmtEventDate(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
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