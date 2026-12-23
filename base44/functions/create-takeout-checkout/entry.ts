// Takeout order checkout — Stripe.
// Public (no auth gate): a buyer need not be logged in to pay for takeout.
// Resolves the pending takeout Order SERVER-SIDE, charges its validated line items
// plus sales tax, and returns { redirectUrl } to Stripe's hosted checkout.
// Correlation: the session carries metadata.kind = "takeout_order" and the order id,
// so stripe-event-deposit-webhook marks the order paid and sends it to the kitchen.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { secrets } from "base44:runtime";
import { createStripeCheckoutSession } from "../../shared/stripeCheckout.js";
import { enforceRateLimit, getClientIp } from "../../shared/rateLimit.js";
import { onlineOrderingClosedNotice } from "../../shared/reservationAvailability.js";

function resolveAppUrl(req: Request): string {
  return (
    req.headers.get("x-base44-app-url") ||
    Deno.env.get("APP_URL") ||
    ""
  );
}

export default async function(req: Request) {
  try {
    if (req.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }
    const stripeSecret = secrets.get("STRIPE_SECRET_KEY");
    if (!stripeSecret) {
      console.error("create-takeout-checkout: STRIPE_SECRET_KEY not set");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }
    const appUrl = resolveAppUrl(req);
    if (!appUrl) {
      console.error("create-takeout-checkout: no app URL");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }

    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || "").trim();
    if (!orderId) {
      return Response.json({ error: "Missing order id" }, { status: 400 });
    }

    // Holiday blackout: no takeout checkout while the kitchen is closed.
    const orderingClosed = onlineOrderingClosedNotice();
    if (orderingClosed) {
      return Response.json({ error: orderingClosed }, { status: 400 });
    }

    // Throttle per visitor so the endpoint can't be used to mass-create Stripe sessions.
    const rl = await enforceRateLimit(req, base44, 'takeout-checkout', getClientIp(req), 10, 600000);
    if (rl) return rl;

    const order = await base44.asServiceRole.entities.Order.get(orderId);
    if (!order) {
      return Response.json({ error: "Order not found" }, { status: 400 });
    }
    if (order.order_type !== "takeout") {
      return Response.json({ error: "This order is not a takeout order" }, { status: 400 });
    }
    if (order.payment_status === "paid") {
      return Response.json({ error: "This order has already been paid." }, { status: 400 });
    }
    if (order.status !== "Pending Payment") {
      return Response.json({ error: "This order is no longer eligible for checkout." }, { status: 400 });
    }
    if (!order.items || order.items.length === 0) {
      return Response.json({ error: "Order has no items" }, { status: 400 });
    }

    // Build the charge from the server-validated order items.
    const lineItems = order.items.map((item: any) => ({
      name: String(item.name || "Menu Item"),
      quantity: Number(item.quantity) || 1,
      unitAmount: Math.round((Number(item.unit_price) || 0) * 100),
    }));

    const subtotal = order.items.reduce(
      (sum: number, item: any) => sum + (Number(item.unit_price) || 0) * (Number(item.quantity) || 0),
      0
    );
    if (subtotal < 0.5) {
      return Response.json({ error: "Order total must be at least $0.50" }, { status: 400 });
    }

    // Sales tax on prepared food, charged at the rate saved in Operations Settings.
    let taxRate = 9.25;
    try {
      const settingsList = await base44.asServiceRole.entities.AppSettings.list();
      const settings = Array.isArray(settingsList) ? settingsList[0] : settingsList?.items?.[0];
      if (settings?.tax_rate) taxRate = Number(settings.tax_rate);
    } catch (settingsErr) {
      console.error("create-takeout-checkout: tax rate lookup failed, using default", settingsErr?.message);
    }
    const taxCents = Math.round(subtotal * taxRate);
    if (taxCents >= 1) {
      lineItems.push({ name: `Sales Tax (${taxRate}%)`, quantity: 1, unitAmount: taxCents });
    }

    const chargedTotalCents = lineItems.reduce(
      (sum: number, item: any) => sum + item.unitAmount * item.quantity,
      0
    );

    // Capture buyer email if signed in; Stripe collects it otherwise.
    let appUser = null;
    try { appUser = await base44.auth.me(); } catch (_) { appUser = null; }

    const session = await createStripeCheckoutSession({
      secretKey: stripeSecret,
      lineItems,
      metadata: {
        kind: "takeout_order",
        order_id: orderId,
        expected_cents: chargedTotalCents,
      },
      successUrl: `${appUrl}/ThankYou`,
      cancelUrl: `${appUrl}/menu`,
      customerEmail: appUser?.email || null,
      clientReferenceId: `takeout:${orderId}`,
    });

    return Response.json({ redirectUrl: session.url });
  } catch (err) {
    console.error("create-takeout-checkout: unhandled error", err);
    return Response.json({ error: "Could not start checkout" }, { status: 502 });
  }
}