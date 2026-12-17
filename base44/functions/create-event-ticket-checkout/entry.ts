// Event ticket checkout — Stripe.
// Takes the id of a reservation submitEventBooking already held as "Pending Payment",
// prices it SERVER-SIDE from the event, and returns { redirectUrl } to Stripe.
// Correlation: metadata.kind = "event_ticket" + the reservation id, so
// stripe-event-deposit-webhook confirms the booking and emails the guest.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { secrets } from "base44:runtime";
import { createStripeCheckoutSession } from "../../shared/stripeCheckout.js";
import { enforceRateLimit, getClientIp } from "../../shared/rateLimit.js";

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
      console.error("create-event-ticket-checkout: STRIPE_SECRET_KEY not set");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }
    const appUrl = resolveAppUrl(req);
    if (!appUrl) {
      console.error("create-event-ticket-checkout: no app URL");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }

    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const reservationId = String(body.reservation_id || "").trim();
    if (!reservationId) {
      return Response.json({ error: "Missing reservation id" }, { status: 400 });
    }

    // Throttle per visitor so the endpoint can't be used to mass-create Stripe sessions.
    const rl = await enforceRateLimit(req, base44, 'event-ticket-checkout', getClientIp(req), 10, 600000);
    if (rl) return rl;

    const reservation = await base44.asServiceRole.entities.Reservation.get(reservationId);
    if (!reservation) {
      return Response.json({ error: "Booking not found" }, { status: 404 });
    }
    if (reservation.status !== "Pending Payment") {
      return Response.json({ error: "This booking is no longer awaiting payment." }, { status: 400 });
    }
    if (!reservation.event_id) {
      return Response.json({ error: "This booking has no event attached." }, { status: 400 });
    }

    const event = await base44.asServiceRole.entities.Event.get(reservation.event_id);
    if (!event) {
      return Response.json({ error: "Event not found" }, { status: 404 });
    }

    // Price comes from the event and the party size held on the reservation,
    // never from the browser.
    const pricePerGuest = Number(event.price_per_guest) || 0;
    const partySize = Number(reservation.party_size) || 1;
    const amountCents = Math.round(pricePerGuest * partySize * 100);
    if (amountCents < 50) {
      return Response.json({ error: "This event does not require payment." }, { status: 400 });
    }

    let appUser = null;
    try { appUser = await base44.auth.me(); } catch (_) { appUser = null; }

    const session = await createStripeCheckoutSession({
      secretKey: stripeSecret,
      lineItems: [{
        name: `${event.title} — ${partySize} guest${partySize === 1 ? "" : "s"}`,
        quantity: 1,
        unitAmount: amountCents,
      }],
      metadata: {
        kind: "event_ticket",
        reservation_id: reservationId,
        expected_cents: amountCents,
      },
      successUrl: `${appUrl}/ThankYou`,
      cancelUrl: `${appUrl}/events`,
      customerEmail: reservation.email || appUser?.email || null,
      clientReferenceId: `event:${reservationId}`,
    });

    return Response.json({ redirectUrl: session.url });
  } catch (err) {
    console.error("create-event-ticket-checkout: unhandled error", err);
    return Response.json({ error: "Could not start checkout" }, { status: 502 });
  }
}