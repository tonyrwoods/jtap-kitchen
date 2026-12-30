import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { sendTransactionalEmail } from '../../shared/sendTransactionalEmail.js';
import { esc } from '../../shared/escapeHtml.js';

// One-off: owner-approved cancellation notice to three unpaid New Year's Eve guests.
const PROMOTION_ID = '6b2b107f18a71ab3b538a724';
const MARK = 'NYE cancellation email';
export const GUESTS = [
  { id: '6b2b108481a6701c0f5a57b1', first: 'Robert' },
  { id: '6b2b108481a6701c0f5a57c8', first: 'Latasha' },
  { id: '6b2b108481a6701c0f5a57b2', first: 'Linda' },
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
      // The text says no payment was received, so never send it to a paid guest.
      if (i.promotion_id !== PROMOTION_ID || i.payment_status === 'Paid' || before.includes(MARK)) {
        results.push({ id: g.id, skipped: true });
        continue;
      }
      await db.EventInvite.update(g.id, { description: `${before} | ${MARK}: sending` });
      let outcome;
      try {
        const r = await sendTransactionalEmail(base44, { to: i.guest_email, subject: "Canceled: New Year's Eve Party at JTAP Kitchen", body: buildEmail(g) });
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

export function buildEmail(g) {
  const p = (t) => `<p style="color:#333;font-size:16px;line-height:1.6;margin:0 0 18px;">${t}</p>`;
  return `<!DOCTYPE html>
<html>
<body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:28px;text-align:center;"><h1 style="color:#C89B4F;font-size:26px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1></div>
    <div style="padding:36px;">
      ${p(`Hi ${esc(g.first)},`)}
      ${p("I'm sorry to tell you that we've had to cancel our New Year's Eve Party on Thursday, December 31. I know this is short notice, and that you had set the evening aside to spend with us.")}
      ${p("Our records show no payment from you, so you owe nothing. Please disregard yesterday's payment reminder. The payment link no longer works.")}
      ${p("If you believe you did pay, or if you have any questions, please call us at 901-213-8085 and we'll make it right.")}
      ${p('Thank you for choosing to celebrate with us. We hope to welcome you to JTAP Kitchen in the new year.')}
      <p style="color:#333;font-size:16px;line-height:1.6;margin:0;">Anthony Woods<br>JTAP Kitchen<br>3397 Summer Ave, Memphis, TN 38122</p>
    </div>
  </div>
</body>
</html>`;
}
