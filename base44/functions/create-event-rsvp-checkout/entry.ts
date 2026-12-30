// Ticket checkout for a public event RSVP (promotion share link).
// Takes the EventInvite id created by submitPublicEventRSVP / submitEventRSVP,
// prices the party SERVER-SIDE from the promotion, and returns { redirectUrl }.
// metadata.kind = "event_rsvp_ticket" + the invite id, so the Stripe webhook
// marks the invite Paid and emails the guest their confirmation.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { secrets } from "base44:runtime";
import { createStripeCheckoutSession } from "../../shared/stripeCheckout.js";
import { enforceRateLimit, getClientIp } from "../../shared/rateLimit.js";

function resolveAppUrl(req: Request): string {
  return req.headers.get("x-base44-app-url") || Deno.env.get("APP_URL") || "";
}

export default async function (req: Request) {
  try {
    if (req.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }
    const stripeSecret = secrets.get("STRIPE_SECRET_KEY");
    const appUrl = resolveAppUrl(req);
    if (!stripeSecret || !appUrl) {
      console.error("create-event-rsvp-checkout: configuration missing");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }

    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const inviteId = String(body.invite_id || "").trim();
    if (!inviteId) {
      return Response.json({ error: "Missing RSVP id" }, { status: 400 });
    }

    const rl = await enforceRateLimit(req, base44, "event-rsvp-checkout", getClientIp(req), 10, 600000);
    if (rl) return rl;

    const invite = await base44.asServiceRole.entities.EventInvite.get(inviteId).catch(() => null);
    if (!invite) {
      return Response.json({ error: "RSVP not found" }, { status: 404 });
    }
    if (invite.rsvp_status !== "Attending") {
      return Response.json({ error: "Please RSVP as Attending before paying." }, { status: 400 });
    }
    if (invite.payment_status === "Paid") {
      return Response.json({ error: "This RSVP is already paid." }, { status: 400 });
    }

    const promotion = await base44.asServiceRole.entities.EventPromotion.get(invite.promotion_id).catch(() => null);
    if (!promotion) {
      return Response.json({ error: "Event not found" }, { status: 404 });
    }
    if (promotion.is_cancelled) {
      return Response.json({ error: "This event has been canceled." }, { status: 400 });
    }

    // Price comes from the promotion and the party size held on the invite,
    // never from the browser.
    const perGuest = Math.max(0, Number(promotion.price_per_guest) - Number(invite.discount_amount || 0));
    const partySize = Number(invite.party_size) || 1;
    const amountCents = Math.round(perGuest * partySize * 100);
    if (amountCents < 50) {
      return Response.json({ error: "This event does not require payment." }, { status: 400 });
    }

    const inviteUrl = `${appUrl}/event-invite/${invite.invite_token}`;

    const session = await createStripeCheckoutSession({
      secretKey: stripeSecret,
      lineItems: [{
        name: `${promotion.title} — ${partySize} ticket${partySize === 1 ? "" : "s"}`,
        quantity: 1,
        unitAmount: amountCents,
      }],
      metadata: {
        kind: "event_rsvp_ticket",
        invite_id: inviteId,
        expected_cents: amountCents,
      },
      successUrl: `${inviteUrl}?paid=1`,
      cancelUrl: inviteUrl,
      customerEmail: invite.guest_email || null,
      clientReferenceId: `event_rsvp:${inviteId}`,
    });

    return Response.json({ redirectUrl: session.url });
  } catch (err) {
    console.error("create-event-rsvp-checkout: unhandled error", (err as Error).message);
    return Response.json({ error: "Could not start checkout" }, { status: 502 });
  }
}