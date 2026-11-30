import { notifyAdmins } from './notifyAdmins.js';
import { sendTransactionalEmail } from './sendTransactionalEmail.js';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * A paid large-party reservation (over 25 guests) is not auto-confirmed: the
 * manager gets the approval request and the guest is told it is under review.
 * Best-effort — never throws.
 *
 * @param {object} base44 - client from createClientFromRequest
 * @param {object} reservation - the Reservation record (fee already paid)
 * @param {string} origin - app origin for the admin link
 */
export async function notifyLargePartyApproval(base44, reservation, origin = '') {
  const total = Number(reservation.deposit_amount) || 0;
  const fee = Number(reservation.large_party_fee) || 0;
  const refundable = Math.max(total - fee, 0);
  const dateLabel = reservation.date
    ? new Date(`${reservation.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : reservation.date;
  const adminUrl = origin ? `${origin}/admin` : '';

  await notifyAdmins(base44, {
    subject: `Approval needed — ${reservation.guest_name}, party of ${reservation.party_size}, ${dateLabel}`,
    body: `<h3 style="margin:0 0 12px;">Large party reservation needs approval</h3>
<p style="margin:0 0 12px;">The large-party fee has been paid. Review and confirm the booking in the admin dashboard.</p>
<p style="margin:0 0 6px;"><strong>Guest:</strong> ${esc(reservation.guest_name)}</p>
<p style="margin:0 0 6px;"><strong>Email:</strong> ${esc(reservation.email)}</p>
<p style="margin:0 0 6px;"><strong>Phone:</strong> ${esc(reservation.phone || 'N/A')}</p>
<p style="margin:0 0 6px;"><strong>Date:</strong> ${esc(dateLabel)} at ${esc(reservation.time)}</p>
<p style="margin:0 0 6px;"><strong>Party size:</strong> ${esc(reservation.party_size)} guests</p>
<p style="margin:0 0 6px;"><strong>Paid today:</strong> $${total.toFixed(2)} ($${fee.toFixed(2)} non-refundable fee + $${refundable.toFixed(2)} refundable deposit)</p>
<p style="margin:0 0 6px;"><strong>Requests:</strong> ${esc(reservation.special_requests || 'None')}</p>
${adminUrl ? `<p style="margin:16px 0 0;"><a href="${adminUrl}">Open the admin dashboard</a></p>` : ''}`,
  });

  if (!reservation.email) return;
  await sendTransactionalEmail(base44, {
    to: reservation.email,
    subject: `We received your large party request — ${dateLabel}`,
    from_name: 'JTAP Kitchen',
    body: `<div style="font-family:Georgia,serif;color:#1a1a1a;line-height:1.7;">
  <p>Hi ${esc((reservation.guest_name || '').split(' ')[0] || 'there')},</p>
  <p>Thank you — we received your payment for your party of ${esc(reservation.party_size)} on <strong>${esc(dateLabel)} at ${esc(reservation.time)}</strong>.</p>
  <p>Your reservation is now with our restaurant manager for approval. We'll email you as soon as it is confirmed.</p>
  <p style="font-size:14px;color:#555;">Paid today: $${total.toFixed(2)} — a $${fee.toFixed(2)} non-refundable booking fee plus a $${refundable.toFixed(2)} per-person deposit that is refundable.</p>
  <p style="font-size:13px;color:#777;">Questions? Call us at 901-213-8085.</p>
</div>`,
  }).catch(() => {});
}