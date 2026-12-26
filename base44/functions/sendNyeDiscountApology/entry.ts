import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { sendTransactionalEmail } from '../../shared/sendTransactionalEmail.js';
import { esc } from '../../shared/escapeHtml.js';

// One-off: apology and $20 per person discount for the three guests who accepted
// while the New Year's Eve invitation showed admission as complimentary.
const PROMOTION_ID = '6b2b107f18a71ab3b538a724';
const INVITE_IDS = ['6b2b108481a6701c0f5a57b1', '6b2b108481a6701c0f5a57c8', '6b2b108481a6701c0f5a57b2'];
const DISCOUNT = 20;
const MARK = 'NYE discount apology email';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const db = base44.asServiceRole.entities;
    const promo = await db.EventPromotion.get(PROMOTION_ID);
    const price = Number(promo.price_per_guest);
    const results = [];
    for (const id of INVITE_IDS) {
      const i = await db.EventInvite.get(id);
      if (i.promotion_id !== PROMOTION_ID || i.rsvp_status !== 'Attending' || i.payment_status === 'Paid' || (i.description || '').startsWith(MARK)) {
        results.push({ id, skipped: true });
        continue;
      }
      // Mark first so a retried run can never email the same guest twice.
      await db.EventInvite.update(id, { discount_amount: DISCOUNT, description: `${MARK}: sending ${new Date().toISOString()}` });
      let outcome;
      try {
        const r = await sendTransactionalEmail(base44, {
          to: i.guest_email,
          subject: "An apology and $20 off per person for New Year's Eve at JTAP Kitchen",
          body: buildEmail(i, price),
        });
        outcome = `sent via ${r.provider} ${new Date().toISOString()}`;
      } catch (err) {
        outcome = `FAILED ${err.message}`.slice(0, 500);
      }
      await db.EventInvite.update(id, { description: `${MARK}: ${outcome}` });
      results.push({ id, outcome });
    }
    return Response.json({ success: true, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

export function buildEmail(i, price) {
  const p = (t) => `<p style="color:#333;font-size:16px;line-height:1.7;margin:0 0 20px;">${t}</p>`;
  const each = price - DISCOUNT;
  const size = Number(i.party_size) || 1;
  const first = String(i.guest_name || '').trim().split(/\s+/)[0];
  const url = `https://jtapkitchen.com/event-invite/${encodeURIComponent(i.invite_token)}`;
  return `<!DOCTYPE html>
<html>
<body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:28px;text-align:center;"><h1 style="color:#C89B4F;font-size:26px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1></div>
    <div style="padding:36px;">
      ${p(`Hi ${esc(first)},`)}
      ${p(`Thank you for your RSVP for ${size} to our New Year's Eve Party. We're looking forward to celebrating with you.`)}
      ${p(`We also owe you an apology. Because of a technical error on our part, your invitation showed admission as complimentary. Tickets are $${price} per person, and we're sorry for the confusion.`)}
      ${p(`To help make it right, we've taken <strong>$${DISCOUNT} off per person</strong>. Your price is <strong>$${each} per person, or $${each * size} for your party of ${size}</strong>. The discount is already applied to your RSVP.`)}
      <p style="text-align:center;margin:0 0 24px;"><a href="${url}" style="display:inline-block;background:#1a1a1a;color:#ffffff;text-decoration:none;padding:14px 28px;border-radius:999px;font-size:16px;">View your RSVP and pay</a></p>
      ${p('Your ticket includes a chef-curated dinner, live music and DJ, a champagne toast and party favors. The party is Thursday, December 31, from 7 PM to 1 AM at 3397 Summer Ave, Memphis.')}
      ${p('Payment confirms your spot, and it is refundable until Monday, December 28 at 4 PM. If your plans have changed, you can update your RSVP on the same page through Tuesday, December 29. Questions? Call us at 901-213-8085.')}
      <p style="color:#333;font-size:16px;line-height:1.7;margin:0;">Anthony Woods<br>JTAP Kitchen</p>
    </div>
  </div>
</body>
</html>`;
}
