// Reservation deposit — Stripe Checkout Session creator.
// Public (no auth gate): a guest need not be logged in to pay a deposit.
// Resolves the reservation + deposit amount SERVER-SIDE from AppSettings
// (the client never sends a price), creates a Stripe Checkout Session, and
// returns { redirectUrl }. Correlation uses client_reference_id + metadata.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.48";
import { secrets } from "base44:runtime";

function resolveAppUrl(req) {
  return (
    req.headers.get("x-base44-app-url") ||
    Deno.env.get("APP_URL") ||
    Deno.env.get("WIX_CHECKOUT_APP_URL") ||
    ""
  );
}

export default async function(req) {
  try {
    if (req.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const reservationId = String(body.reservationId || "").trim();
    if (!reservationId) {
      return Response.json({ error: "Missing reservation id" }, { status: 400 });
    }

    // Only an administrator may collect a recorded balance or preview its quote.
    // Public guest checkout continues to use the standard server-calculated price.
    const collectFees = body.collectFees === true;
    if (collectFees || body.previewOnly === true) {
      const user = await base44.auth.me().catch((e) => e.status === 401 ? null : Promise.reject(e));
      if (user?.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });
      if (!collectFees) return Response.json({ error: "Fee collection is required for a preview." }, { status: 400 });
    }

    const reservation = await base44.asServiceRole.entities.Reservation.get(reservationId)
      .catch((e) => e.status === 404 ? null : Promise.reject(e));
    console.log("create-reservation-deposit-checkout: reservation loaded", { reservationId, status: reservation?.status, deposit_status: reservation?.deposit_status });
    if (!reservation) {
      return Response.json({ error: "Reservation not found" }, { status: 400 });
    }
    if (reservation.deposit_status === "Paid") {
      return Response.json({ error: "Deposit has already been paid." }, { status: 400 });
    }
    // The deposit is optional, so a guest may add it to an already-confirmed
    // reservation as well as pay it while the reservation is pending.
    if (!["Pending Payment", "Pending Approval", "Confirmed", "Pending"].includes(reservation.status)) {
      return Response.json({ error: "This reservation is no longer eligible for deposit checkout." }, { status: 400 });
    }

    // Admin collection honors the saved amount due, including partial payments
    // and waived deposits, rather than reapplying the standard large-party fees.
    const recordedAmount = Number(reservation.deposit_amount);
    const usesRecordedAmount = collectFees && Number.isFinite(recordedAmount) && recordedAmount > 0;
    let depositPerGuest = 0;
    if (!usesRecordedAmount) {
      const settingsList = await base44.asServiceRole.entities.AppSettings.list();
      const settings = Array.isArray(settingsList) ? settingsList[0] : settingsList?.items?.[0];
      if (!settings) return Response.json({ error: "Settings not configured" }, { status: 500 });
      depositPerGuest = Number(settings.reservation_deposit_amount) || 10;
    }
    const largePartyFee = collectFees && !usesRecordedAmount ? 300 : Number(reservation.large_party_fee) || 0;
    const refundable = usesRecordedAmount ? 0 : depositPerGuest * (Number(reservation.party_size) || 1);
    const deposit = Math.round((usesRecordedAmount ? recordedAmount : largePartyFee + refundable) * 100) / 100;
    if (!Number.isFinite(deposit) || deposit < 0.5) {
      return Response.json({ error: "Deposit amount too low" }, { status: 400 });
    }
    // An admin may collect only part of what is owed today; it never exceeds the balance.
    let charge = deposit;
    if (collectFees && body.amount !== undefined && body.amount !== null && body.amount !== "") {
      const requested = Math.round(Number(body.amount) * 100) / 100;
      if (!Number.isFinite(requested) || requested < 0.5) {
        return Response.json({ error: "The amount to collect must be at least $0.50." }, { status: 400 });
      }
      if (requested > deposit + 0.005) {
        return Response.json({ error: "That is more than the balance due." }, { status: 400 });
      }
      charge = requested;
    }
    const quote = {
      total: deposit, amount: charge, remaining: Math.round((deposit - charge) * 100) / 100,
      usesRecordedAmount, bookingFee: largePartyFee,
      refundable, perGuest: depositPerGuest, depositNotes: reservation.deposit_notes || "",
      requiresApproval: largePartyFee > 0,
    };
    if (body.previewOnly === true) return Response.json({ quote });
    if (collectFees && body.expectedAmount !== undefined && Number(body.expectedAmount) !== deposit) {
      return Response.json({ error: "The balance changed. Close and reopen Collect fees to review the current amount." }, { status: 409 });
    }

    const stripeSecret = secrets.get("STRIPE_SECRET_KEY");
    const appUrl = resolveAppUrl(req);
    if (!stripeSecret || !appUrl) {
      console.error("create-reservation-deposit-checkout: payment configuration missing");
      return Response.json({ error: "Payments not configured" }, { status: 500 });
    }
    const params = new URLSearchParams();
    params.set("mode", "payment");
    params.set("line_items[0][price_data][currency]", "usd");
    params.set("line_items[0][price_data][unit_amount]", String(Math.round(charge * 100)));
    params.set("line_items[0][price_data][product_data][name]", usesRecordedAmount
      ? `JTAP Kitchen Reservation Balance — Party of ${reservation.party_size}`
      : largePartyFee > 0
        ? `JTAP Kitchen Large Party Booking Fee & Deposit — Party of ${reservation.party_size}`
        : `JTAP Kitchen Reservation Deposit — Party of ${reservation.party_size}`);
    params.set("line_items[0][price_data][product_data][tax_code]", "txcd_40060003");
    params.set("line_items[0][quantity]", "1");
    // Stripe Tax: prepared food, calculated from the guest's billing address.
    params.set("automatic_tax[enabled]", "true");
    params.set("billing_address_collection", "required");
    params.set("client_reference_id", reservationId);
    params.set("metadata[reservation_id]", reservationId);
    params.set("metadata[deposit_amount]", String(charge));
    if (reservation.email) params.set("customer_email", reservation.email);
    params.set("success_url", `${appUrl}/reserve/${reservation.confirm_token || reservationId}?deposit=paid`);
    params.set("cancel_url", `${appUrl}/book`);

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecret}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
      signal: AbortSignal.timeout(15000),
    });

    if (!stripeRes.ok) {
      const errText = await stripeRes.text();
      console.error("create-reservation-deposit-checkout: Stripe session create failed", { status: stripeRes.status, errText });
      return Response.json({ error: "Could not start checkout" }, { status: 502 });
    }

    const session = await stripeRes.json();
    const redirectUrl = session?.url;
    if (!redirectUrl) {
      console.error("create-reservation-deposit-checkout: Stripe returned no session url", session);
      return Response.json({ error: "Could not start checkout" }, { status: 502 });
    }

    // Persist deposit amount on the reservation
    try {
      await base44.asServiceRole.entities.Reservation.update(reservationId, {
        deposit_amount: deposit,
        ...(collectFees && !usesRecordedAmount ? { large_party_fee: largePartyFee } : {}),
      });
      console.log("create-reservation-deposit-checkout: deposit amount saved", { reservationId, deposit });
    } catch (updateErr) {
      console.error("create-reservation-deposit-checkout: saving deposit amount failed", {
        message: updateErr?.message,
        detail: updateErr?.response?.data,
      });
    }

    return Response.json({ redirectUrl, ...(collectFees ? { quote } : {}) });
  } catch (err) {
    console.error("create-reservation-deposit-checkout: unhandled error", err, err?.response?.data);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}