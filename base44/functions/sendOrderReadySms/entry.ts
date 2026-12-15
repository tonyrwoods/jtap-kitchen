// Order-ready text — base44/functions/sendOrderReadySms/entry.ts
//
// One text to a takeout guest the moment the kitchen marks their order Ready,
// which is the promise the phone receptionist makes ("we can text you when it's
// ready"). Runs from the "Order Ready Text" workflow on the Order's status
// change, so it never fires for dine-in orders or for guests who did not tick
// the box: a phone number on the order is not consent on its own.
//
// sendSms honors STOP opt-outs (SmsOptOut), so a guest who replied STOP is
// never texted again, whatever this function asks for.

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { secrets } from 'base44:runtime';
import { sendSms } from '../../shared/sendSms.js';

export default async function (req) {
  try {
    if (req.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }

    const base44 = createClientFromRequest(req);

    // Only the workflow calls this, and a workflow step runs as an admin. The
    // function's URL is public, so it must not text anyone without that check.
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const orderId = body.order_id || body.entity_id;
    if (!orderId) {
      return Response.json({ error: 'order_id is required' }, { status: 400 });
    }

    const order = await base44.asServiceRole.entities.Order.get(orderId);
    if (!order) {
      return Response.json({ error: 'Order not found' }, { status: 404 });
    }

    // The workflow already filters on Ready; this keeps a manual call honest.
    if (order.status !== 'Ready') {
      return Response.json({ sent: false, reason: `Order is ${order.status}, not Ready.` });
    }
    if (!order.sms_opt_in) {
      return Response.json({ sent: false, reason: 'Guest did not ask for a text.' });
    }
    if (!order.pickup_phone) {
      return Response.json({ sent: false, reason: 'No pickup phone on the order.' });
    }
    if (order.ready_sms_sent_at) {
      return Response.json({ sent: false, reason: 'Ready text already sent.' });
    }

    const accountSid = secrets.get('TWILIO_ACCOUNT_SID');
    const authToken = secrets.get('TWILIO_AUTH_TOKEN');
    const fromNumber = secrets.get('TWILIO_FROM_NUMBER');
    if (!accountSid || !authToken || !fromNumber) {
      console.error('sendOrderReadySms: Twilio credentials are not configured');
      return Response.json({ sent: false, reason: 'Texting is not configured.' }, { status: 500 });
    }

    const firstName = String(order.pickup_name || order.customer_name || '').split(' ')[0] || 'there';

    const result = await sendSms({
      to: order.pickup_phone,
      body: `JTAP Kitchen: Hi ${firstName}, your order is ready for pickup! Questions? Call 901-213-8085. Reply STOP to opt out.`,
      accountSid,
      authToken,
      fromNumber,
      base44,
    });

    if (result?.opted_out) {
      return Response.json({ sent: false, reason: 'Guest opted out of texts.' });
    }

    await base44.asServiceRole.entities.Order.update(order.id, {
      ready_sms_sent_at: new Date().toISOString(),
    });

    return Response.json({ sent: true, to: order.pickup_phone });
  } catch (error) {
    console.error('sendOrderReadySms failed:', error);
    return Response.json({ error: error.message || 'Could not send the ready text' }, { status: 500 });
  }
}