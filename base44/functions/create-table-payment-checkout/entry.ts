// Pay-at-table checkout — Stripe.
// Public (no auth gate): a guest at a table need not be logged in to pay.
// Looks up all unpaid orders at the table SERVER-SIDE, charges subtotal + tax + tip
// in one line, and returns { redirectUrl } to Stripe's hosted checkout.
// Correlation: metadata.kind = "table_payment" and the table number, so
// stripe-event-deposit-webhook settles every unpaid order at that table.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { secrets } from "base44:runtime";
import { verifyTableBillToken } from "../../shared/tableBillToken.js";
import { createStripeCheckoutSession } from "../../shared/stripeCheckout.js";
import { enforceRateLimit, getClientIp } from "../../shared/rateLimit.js";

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
      console.error("create-table-payment-checkout: STRIPE_SECRET_KEY not set");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }
    const appUrl = resolveAppUrl(req);
    if (!appUrl) {
      console.error("create-table-payment-checkout: no app URL");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }

    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const tableNumber = Number(body.table_number);
    const tipAmount = Math.max(0, Number(body.tip_amount) || 0);

    if (!Number.isFinite(tableNumber) || tableNumber < 1 || tableNumber > 999) {
      return Response.json({ error: "A valid table number is required" }, { status: 400 });
    }

    // Same per-table QR token getTableBill requires: a table number alone must not be
    // enough to start a charge against someone else's bill.
    const validToken = await verifyTableBillToken(tableNumber, body.token);
    if (!validToken) {
      return Response.json({ error: "Invalid or missing table token. Please scan the QR code on your table." }, { status: 403 });
    }

    // Throttle per visitor so the endpoint can't be used to mass-create Stripe sessions.
    const rl = await enforceRateLimit(req, base44, 'table-payment-checkout', getClientIp(req), 10, 600000);
    if (rl) return rl;

    // Fetch all unpaid orders at this table
    const page = await base44.asServiceRole.entities.Order.filter(
      { table_number: tableNumber, payment_status: "unpaid" },
      { sort: "-created_date", limit: 100 }
    );
    const orders = page.items || [];

    if (orders.length === 0) {
      return Response.json({ error: "No unpaid orders found for this table." }, { status: 400 });
    }

    let subtotal = 0;
    for (const order of orders) {
      for (const item of (order.items || [])) {
        subtotal += (Number(item.unit_price) || 0) * (Number(item.quantity) || 0);
      }
    }

    // Fetch tax rate from AppSettings
    let taxRate = 9.25;
    try {
      const settingsPage = await base44.asServiceRole.entities.AppSettings.filter({}, { limit: 1 });
      const settings = settingsPage.items?.[0] || settingsPage[0];
      if (settings?.tax_rate) taxRate = Number(settings.tax_rate);
    } catch (_) {}

    const taxAmount = subtotal * taxRate / 100;
    const total = subtotal + taxAmount + tipAmount;

    if (total < 0.5) {
      return Response.json({ error: "Bill total must be at least $0.50" }, { status: 400 });
    }

    // The guest was shown a total when the page loaded. If another dish was added
    // from a second phone since then, the charge would be higher than what they
    // agreed to — send them back to review the new bill instead.
    const expectedTotal = Number(body.expected_total);
    if (Number.isFinite(expectedTotal) && Math.abs(total - expectedTotal) > 0.01) {
      console.log("create-table-payment-checkout: bill changed", { tableNumber, expectedTotal, total });
      return Response.json(
        {
          error: "Your bill changed while you were paying. Please review the new total.",
          total: Number(total.toFixed(2)),
        },
        { status: 409 }
      );
    }

    const totalCents = Math.round(total * 100);
    const productName = tipAmount > 0
      ? `Table ${tableNumber} Payment (incl. $${tipAmount.toFixed(2)} tip)`
      : `Table ${tableNumber} Payment`;

    let appUser = null;
    try { appUser = await base44.auth.me(); } catch (_) { appUser = null; }

    const session = await createStripeCheckoutSession({
      secretKey: stripeSecret,
      lineItems: [{ name: productName, quantity: 1, unitAmount: totalCents }],
      metadata: {
        kind: "table_payment",
        table_number: tableNumber,
        expected_cents: totalCents,
      },
      successUrl: `${appUrl}/ThankYou`,
      cancelUrl: `${appUrl}/pay-at-table?table=${encodeURIComponent(tableNumber)}&token=${encodeURIComponent(body.token || "")}`,
      customerEmail: appUser?.email || null,
      clientReferenceId: `table:${tableNumber}`,
    });

    return Response.json({ redirectUrl: session.url });
  } catch (err) {
    console.error("create-table-payment-checkout: unhandled error", err);
    return Response.json({ error: "Could not start checkout" }, { status: 502 });
  }
}