import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { sendTransactionalEmail } from '../../shared/sendTransactionalEmail.js';
import { esc } from '../../shared/escapeHtml.js';

// One-off: owner-approved payment reminder to three unpaid New Year's Eve guests.
const PROMOTION_ID = '6b2b107f18a71ab3b538a724';
const MARK = 'NYE payment reminder';
export const GUESTS = [
  { id: '6b2b108481a6701c0f5a57b1', first: 'Robert', who: 'you, Seporia and Dorothy', size: 3 },
  { id: '6b2b108481a6701c0f5a57c8', first: 'Latasha', who: 'you and your guest', size: 2 },
  { id: '6b2b108481a6701c0f5a57b2', first: 'Linda', who: 'you and Sheena', size: 2, vegetarian: true },
];

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const db = base44.asServiceRole.entities;
    const results = [];
    for (const g of GUESTS) {
      const i = await db.EventInvite.get(g.id);
      const before = i.description || '';
      if (i.promotion_id !== PROMOTION_ID || i.rsvp_status !== 'Attending' || i.payment_status === 'Paid' ||
          Number(i.party_size) !== g.size || Number(i.discount_amount) !== 20 || before.includes(MARK)) {
        results.push({ id: g.id, skipped: true });
        continue;
      }
      // Mark first so a retried run can never email the same guest twice.
      await db.EventInvite.update(g.id, { description: `${before} | ${MARK}: sending` });
      let outcome;
      try {
        const r = await sendTransactionalEmail(base44, { to: i.guest_email, subject: subjectFor(g), body: buildEmail(g, i.invite_token) });
        outcome = `sent via ${r.provider} ${new Date().toISOString()}`;
      } catch (err) {
        outcome = `FAILED ${err.message}`.slice(0, 400);
      }
      await db.EventInvite.update(g.id, { description: `${before} | ${MARK}: ${outcome}` });
      results.push({ id: g.id, outcome });
    }
    return Response.json({ success: true, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

export function subjectFor(g) {
  return `Your ${g.size} seats for New Year's Eve at JTAP Kitchen: please pay by Wednesday, 2 PM`;
}

export function buildEmail(g, token) {
  const p = (t) => `<p style="color:#333;font-size:16px;line-height:1.6;margin:0 0 18px;">${t}</p>`;
  const url = `https://jtapkitchen.com/event-invite/${encodeURIComponent(token)}`;
  const call = g.vegetarian
    ? p('We have your vegetarian request. The menu now includes vegan potato soup, a vegan coconut rice bowl with veggies and crispy tofu, and a vegan fruit plate for dessert.') +
      p('Please call us at 901-213-8085 to tell us whether the vegetarian meal is for one or both of you, along with your menu choices and any allergies. Our kitchen prepares fish and shellfish.')
    : p("Please also call us at 901-213-8085 with each guest's menu choices and any allergies. Our kitchen prepares fish and shellfish.");
  return `<!DOCTYPE html>
<html>
<body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:28px;text-align:center;"><h1 style="color:#C89B4F;font-size:26px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1></div>
    <div style="padding:36px;">
      ${p(`Hi ${esc(g.first)},`)}
      ${p(`We're looking forward to ringing in 2027 with ${esc(g.who)} on Thursday night. Your payment hasn't come through yet, and it's what confirms your ${g.size} seats.`)}
      ${p(`We've extended the deadline to <strong>Wednesday, December 30 at 2:00 PM</strong>, so Chef Antonio knows how many dinners to prepare. Your $20 per person discount still applies:`)}
      ${p(`<strong>${g.size} guests x $80 = $${g.size * 80}</strong>`)}
      ${p(`Pay online here:<br><a href="${url}" style="color:#8a5a12;word-break:break-all;">${url}</a>`)}
      ${p('Before you pay, please note that the refund deadline has passed, so payments made now are non-refundable.')}
      ${call}
      ${p('Course 1: seafood bisque or potato soup (vegan)<br>Course 3: Creole Catfish, grilled chicken breast with Creole tomato sauce, or coconut rice bowl with veggies and crispy tofu (vegan)<br>Course 4: crème brûlée cheesecake or fruit plate (vegan)')}
      ${p('If your plans have changed, just let us know by phone.')}
      <p style="color:#333;font-size:16px;line-height:1.6;margin:0;">Thank you,<br>Anthony Woods<br>JTAP Kitchen<br>3397 Summer Ave, Memphis, TN 38122</p>
    </div>
  </div>
</body>
</html>`;
}
