// Gift card checkout — Stripe.
// Takes the id of a gift card already created as "Pending Payment" by
// submitGiftCardPurchase, verifies the caller owns it, and charges its amount.
// Correlation: metadata.kind = "gift_card" + the card id, so
// stripe-event-deposit-webhook activates the card once payment lands.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { secrets } from "base44:runtime";
import { createStripeCheckoutSession } from "../../shared/stripeCheckout.js";

function resolveAppUrl(req: Request): string {
  return req.headers.get("x-base44-app-url") || Deno.env.get("APP_URL") || "";
}

export default async function(req: Request) {
  try {
    if (req.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }
    const stripeSecret = secrets.get("STRIPE_SECRET_KEY");
    if (!stripeSecret) {
      console.error("create-gift-card-checkout: STRIPE_SECRET_KEY not set");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }
    const appUrl = resolveAppUrl(req);
    if (!appUrl) {
      console.error("create-gift-card-checkout: no app URL");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }

    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: "Sign in required to buy a gift card." }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const giftCardId = String(body.gift_card_id || "").trim();
    if (!giftCardId) {
      return Response.json({ error: "Missing gift card id" }, { status: 400 });
    }

    const card = await base44.asServiceRole.entities.GiftCard.get(giftCardId);
    if (!card) {
      return Response.json({ error: "Gift card not found" }, { status: 404 });
    }
    // Only the purchaser who created the pending card may pay for it.
    if (String(card.purchaser_email || "").toLowerCase() !== String(user.email || "").toLowerCase()) {
      return Response.json({ error: "This gift card belongs to another account." }, { status: 403 });
    }
    if (card.status !== "Pending Payment") {
      return Response.json({ error: "This gift card has already been paid for." }, { status: 400 });
    }

    const amount = Number(card.amount) || 0;
    const amountCents = Math.round(amount * 100);
    if (amountCents < 50) {
      return Response.json({ error: "Gift card amount must be at least $0.50" }, { status: 400 });
    }

    const session = await createStripeCheckoutSession({
      secretKey: stripeSecret,
      lineItems: [{ name: `JTAP Kitchen Gift Card — $${amount.toFixed(2)}`, quantity: 1, unitAmount: amountCents }],
      metadata: {
        kind: "gift_card",
        gift_card_id: giftCardId,
        expected_cents: amountCents,
      },
      successUrl: `${appUrl}/ThankYou`,
      cancelUrl: `${appUrl}/gift-cards`,
      customerEmail: user.email || null,
      clientReferenceId: `giftcard:${giftCardId}`,
    });

    return Response.json({ redirectUrl: session.url });
  } catch (err) {
    console.error("create-gift-card-checkout: unhandled error", err);
    return Response.json({ error: "Could not start checkout" }, { status: 502 });
  }
}