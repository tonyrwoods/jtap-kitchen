import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { sendTransactionalEmail } from '../../shared/sendTransactionalEmail.js';
import { esc } from '../../shared/escapeHtml.js';

// One-off: price correction to New Year's Eve invitees who have not replied.
const PROMOTION_ID = '6b2b107f18a71ab3b538a724';
const GROUP_ID = '6b2dca5311961f6be69730f8';
const MARK = 'NYE price correction email';
const SUBJECT = "Correction: New Year's Eve Party price";
const norm = (e) => String(e || '').trim().toLowerCase();

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { mode, only_email } = await req.json().catch(() => ({}));
    const db = base44.asServiceRole.entities;
    const group = await db.ContactGroup.get(GROUP_ID);
    const names = new Map((group.contacts || []).map((c) => [norm(c.email), c.name]));
    const subs = await db.Subscriber.filter({ is_active: false });
    const optedOut = new Set(subs.map((s) => norm(s.email)));
    const invites = await db.EventInvite.filter({ promotion_id: PROMOTION_ID }, '-created_date', 500);

    const skipped = { replied: 0, unsubscribed: 0, already_sent: 0, not_on_list: 0, duplicate: 0 };
    const seen = new Set();
    const todo = [];
    for (const i of invites) {
      const email = norm(i.guest_email);
      if (i.rsvp_status !== 'Pending') skipped.replied++;
      else if (!names.has(email)) skipped.not_on_list++;
      else if (optedOut.has(email)) skipped.unsubscribed++;
      else if ((i.description || '').startsWith(MARK)) skipped.already_sent++;
      else if (seen.has(email)) skipped.duplicate++;
      else { seen.add(email); if (!only_email || email === norm(only_email)) todo.push(i); }
    }

    const report = (o) => db.ContactGroup.update(GROUP_ID, { description: JSON.stringify({ at: new Date().toISOString(), ...o }).slice(0, 1000) });
    if (mode !== 'send') {
      await report({ dry_run: true, invites: invites.length, would_send: todo.length, skipped });
      return Response.json({ dry_run: true, invites: invites.length, would_send: todo.length, skipped, sample: todo[0] ? buildEmail(names.get(norm(todo[0].guest_email)), todo[0].invite_token) : null });
    }

    let sent = 0;
    const providers = {};
    const errors = [];
    const sendOne = async (i) => {
      // Mark first so a retried run can never email the same guest twice.
      await db.EventInvite.update(i.id, { description: `${MARK}: ${new Date().toISOString()}` });
      try {
        const r = await sendTransactionalEmail(base44, { to: i.guest_email, subject: SUBJECT, body: buildEmail(names.get(norm(i.guest_email)), i.invite_token) });
        providers[r.provider] = (providers[r.provider] || 0) + 1;
        sent++;
      } catch (err) {
        errors.push({ email: i.guest_email, error: err.message });
      }
    };
    for (let k = 0; k < todo.length; k += 4) await Promise.allSettled(todo.slice(k, k + 4).map(sendOne));
    await report({ attempted: todo.length, sent, providers, skipped, errors });
    return Response.json({ success: true, attempted: todo.length, sent, providers, skipped, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}

function buildEmail(name, token) {
  const p = (t) => `<p style="color:#333;font-size:16px;line-height:1.7;margin:0 0 20px;">${t}</p>`;
  const url = `https://jtapkitchen.com/event-invite/${encodeURIComponent(token)}`;
  return `<!DOCTYPE html>
<html>
<body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:28px;text-align:center;"><h1 style="color:#C89B4F;font-size:26px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1></div>
    <div style="padding:36px;">
      ${p(`Hi ${esc(name)},`)}
      ${p("Our New Year's Eve invitation listed admission as complimentary. That was our mistake, and we're sorry for the confusion.")}
      ${p('Tickets are $100 per person and include a chef-curated dinner, live music and DJ, a champagne toast and party favors. The party is Thursday, December 31, from 7 PM to 1 AM.')}
      ${p(`We'd still love to celebrate with you. <a href="${url}" style="color:#8a6420;">RSVP</a> by Tuesday, December 29, and call 901-213-8085 to arrange payment, which confirms your spot. Payments are refundable until Monday, December 28 at 4 PM.`)}
      <p style="color:#333;font-size:16px;line-height:1.7;margin:0;">Anthony Woods<br>JTAP Kitchen</p>
    </div>
  </div>
</body>
</html>`;
}
