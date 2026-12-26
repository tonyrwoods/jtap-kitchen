// Stripe deposit webhook — handles BOTH Event Center and Reservation deposits.
// Verifies the Stripe signature (manual Web Crypto HMAC-SHA256, no SDK dependency),
// then on `checkout.session.completed` routes by metadata:
//   metadata.reservation_id → mark Reservation deposit Paid + confirm
//   metadata.inquiry_id      → mark EventCenterInquiry deposit Paid + email
// Idempotent: only acts while deposit_status is still "Unpaid". Public endpoint.
// A missing/deleted record answers 404 instead of throwing, so Stripe does not retry.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.48";
import { secrets } from "base44:runtime";
import { sendEventDepositEmail } from "../../shared/sendEventDepositEmail.js";
import { notifyLargePartyApproval } from "../../shared/largePartyApproval.js";
import { postLedgerPayment, paymentEntry, sendBanquetReceipt } from "../../shared/banquetPayments.js";
import { fulfillTakeoutOrder, fulfillTablePayment } from "../../shared/orderPaymentFulfillment.js";
import { fulfillEventTicket, fulfillEventRsvpTicket } from "../../shared/eventTicketFulfillment.js";

function resolveAppUrl(req) {
  return req.headers.get("x-base44-app-url") || Deno.env.get("APP_URL") || "";
}

// Stripe signs webhooks as: t=<timestamp>,v1=<hex hmac of "{timestamp}.{rawBody}">.
// We recompute the HMAC with Web Crypto and constant-time compare against each v1.
async function verifyStripeSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader) throw new Error("Missing stripe-signature header");
  const parts = { timestamp: null, signatures: [] };
  for (const piece of signatureHeader.split(",")) {
    const idx = piece.indexOf("=");
    if (idx < 0) continue;
    const k = piece.slice(0, idx).trim();
    const v = piece.slice(idx + 1).trim();
    if (k === "t") parts.timestamp = v;
    else if (k === "v1") parts.signatures.push(v);
  }
  if (!parts.timestamp || parts.signatures.length === 0) {
    throw new Error("Malformed stripe-signature header");
  }
  // Reject replays older than 5 minutes.
  const ageMs = Math.abs(Date.now() - Number(parts.timestamp) * 1000);
  if (Number.isNaN(ageMs) || ageMs > 5 * 60 * 1000) {
    throw new Error("Timestamp outside tolerance");
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digestBuf = await crypto.subtle.sign("HMAC", key, enc.encode(`${parts.timestamp}.${rawBody}`));
  const computed = Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  let matched = false;
  for (const sig of parts.signatures) {
    if (sig.length !== computed.length) continue;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ computed.charCodeAt(i);
    if (diff === 0) { matched = true; break; }
  }
  if (!matched) throw new Error("Signature mismatch");
  return JSON.parse(rawBody);
}

// Record every outcome so a payment that never lands is visible in the admin
// dashboard instead of disappearing. Logging must never break fulfillment.
async function logEvent(db, entry) {
  try {
    await db.entities.PaymentEventLog.create({
      provider: "Stripe",
      received_at: new Date().toISOString(),
      ...entry,
    });
  } catch (logErr) {
    console.error("stripe-event-deposit-webhook: event log failed", logErr?.message);
  }
}

export default async function(req) {
  try {
    if (req.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }
    // base44 auth setup BEFORE Stripe signature validation (per platform guidance).
    const base44 = createClientFromRequest(req);
    const webhookSecret = secrets.get("STRIPE_WEBHOOK_SECRET");
    if (!webhookSecret) {
      console.error("stripe-event-deposit-webhook: STRIPE_WEBHOOK_SECRET not set");
      return Response.json({ error: "Webhook not configured" }, { status: 500 });
    }

    const rawBody = await req.text();
    const signature = req.headers.get("stripe-signature") || "";

    let event;
    try {
      event = await verifyStripeSignature(rawBody, signature, webhookSecret);
    } catch (err) {
      console.error("stripe-event-deposit-webhook: signature verification failed", err.message);
      await logEvent(base44.asServiceRole, {
        event_type: "signature_verification_failed",
        event_id: "",
        status: "Needs Attention",
        reference_type: "Unknown",
        summary: "A Stripe notification arrived but its signature could not be verified, so no payment was applied.",
        error_message: err.message,
      });
      return Response.json({ error: "Invalid signature" }, { status: 401 });
    }

    const session = event.data && event.data.object;
    const db = base44.asServiceRole;
    const meta = (session && session.metadata) || {};
    const refId = (session && session.client_reference_id) || "";
    const paymentId = (session && (session.payment_intent || session.id)) || null;
    const referenceType = meta.reservation_id
      ? "Reservation"
      : (meta.inquiry_id || refId) ? "Event Inquiry" : "Unknown";
    const referenceId = meta.reservation_id || meta.inquiry_id || refId || "";

    // Fulfill only when the session is actually paid: completed(paid) for card,
    // or async_payment_succeeded for delayed payment methods. For completed
    // sessions still pending (async), wait for the succeeded event.
    const shouldFulfill =
      event.type === "checkout.session.async_payment_succeeded" ||
      (event.type === "checkout.session.completed" && session && session.payment_status === "paid");

    if (!shouldFulfill) {
      // expired / async_payment_failed / completed-but-unpaid: no fulfillment.
      // The inquiry stays Unpaid so the team can see no payment landed.
      console.log("stripe-event-deposit-webhook: ignoring event", { type: event.type, payment_status: session && session.payment_status });
      await logEvent(db, {
        event_type: event.type,
        event_id: event.id || "",
        status: "Ignored",
        reference_type: referenceType,
        reference_id: referenceId,
        amount: Number(meta.deposit_amount) || 0,
        summary: `Received with no completed payment (${(session && session.payment_status) || "no payment status"}), so nothing was applied.`,
      });
      return Response.json({ received: true, ignored: event.type });
    }

    // This app's own checkouts (takeout, pay-at-table, gift cards) tag their sessions
    // with metadata.kind so they route here instead of the deposit branches.
    if (meta.kind === "takeout_order" || meta.kind === "table_payment" || meta.kind === "event_ticket" || meta.kind === "event_rsvp_ticket" || meta.kind === "gift_card") {
      const expectedCents = Number(meta.expected_cents) || 0;
      if (Number(session.amount_total) !== expectedCents) {
        console.error("stripe-event-deposit-webhook: amount mismatch", { kind: meta.kind, charged: session.amount_total, expected: expectedCents });
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Needs Attention",
          reference_type: "Unknown",
          amount: Number(session.amount_total || 0) / 100,
          summary: "A payment came in for an amount that did not match what was ordered, so nothing was fulfilled.",
          error_message: `Charged ${session.amount_total} vs expected ${expectedCents} cents`,
        });
        return Response.json({ received: true, mismatch: true });
      }

      const buyerEmail = (session.customer_details && session.customer_details.email) || session.customer_email || null;
      const paidTotal = Number(session.amount_total) / 100;

      if (meta.kind === "takeout_order") {
        const orderId = String(meta.order_id || "");
        let orderExists = true;
        try {
          await db.entities.Order.get(orderId);
        } catch {
          orderExists = false;
        }
        if (!orderExists) {
          await logEvent(db, {
            event_type: event.type,
            event_id: event.id || "",
            status: "Needs Attention",
            reference_type: "Unknown",
            amount: paidTotal,
            summary: "A takeout payment succeeded but the order no longer exists, so nothing was fulfilled.",
            error_message: `Order ${orderId} not found`,
          });
          return Response.json({ error: "Order not found" }, { status: 404 });
        }
        const result = await fulfillTakeoutOrder(base44, db, orderId, { buyerEmail, paidTotal, paymentRef: paymentId });
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: result.applied ? "Processed" : "Ignored",
          reference_type: "Unknown",
          reference_id: orderId,
          amount: paidTotal,
          summary: result.applied
            ? `Takeout payment received — the order was sent to the kitchen.`
            : "This takeout order was already paid, so nothing changed.",
        });
        return Response.json({ received: true });
      }

      if (meta.kind === "table_payment") {
        const tableNumber = Number(meta.table_number);
        const result = await fulfillTablePayment(base44, db, tableNumber, { buyerEmail, paidTotal, paymentRef: paymentId });
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: result.applied ? "Processed" : "Ignored",
          reference_type: "Unknown",
          reference_id: String(tableNumber),
          amount: paidTotal,
          summary: result.applied
            ? `Table ${tableNumber} paid — ${result.orders} order(s) settled.`
            : `Table ${tableNumber} had no unpaid orders, so nothing changed.`,
        });
        return Response.json({ received: true });
      }

      if (meta.kind === "event_ticket") {
        const reservationId = String(meta.reservation_id || "");
        const result = await fulfillEventTicket(base44, db, reservationId);
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: result.applied ? "Processed" : "Ignored",
          reference_type: "Reservation",
          reference_id: reservationId,
          amount: paidTotal,
          summary: result.applied
            ? `Event ticket paid — the booking was confirmed and the guest emailed.`
            : "This event booking was already settled, so nothing changed.",
        });
        return Response.json({ received: true });
      }

      if (meta.kind === "event_rsvp_ticket") {
        const inviteId = String(meta.invite_id || "");
        const result = await fulfillEventRsvpTicket(base44, db, inviteId, paymentId);
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: result.applied ? "Processed" : "Ignored",
          reference_type: "Unknown",
          reference_id: inviteId,
          amount: paidTotal,
          summary: result.applied
            ? `Event RSVP ticket paid — the guest's tickets were confirmed and emailed.`
            : "This event RSVP was already paid, so nothing changed.",
        });
        return Response.json({ received: true });
      }

      // Gift card: activating the card triggers the sendGiftCardConfirmation
      // automation (Pending → Active), which emails purchaser and recipient.
      const giftCardId = String(meta.gift_card_id || "");
      let card = null;
      try {
        card = await db.entities.GiftCard.get(giftCardId);
      } catch (lookupErr) {
        console.error("stripe-event-deposit-webhook: gift card lookup failed", { giftCardId, message: lookupErr?.message });
      }
      if (!card) {
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Needs Attention",
          reference_type: "Unknown",
          reference_id: giftCardId,
          amount: paidTotal,
          summary: "A gift card payment succeeded but the card no longer exists, so it was not activated.",
          error_message: `Gift card ${giftCardId} not found`,
        });
        return Response.json({ error: "Gift card not found" }, { status: 404 });
      }
      if (card.status === "Pending Payment") {
        await db.entities.GiftCard.update(giftCardId, { status: "Active" });
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Processed",
          reference_type: "Unknown",
          reference_id: giftCardId,
          amount: paidTotal,
          summary: `Gift card ${card.code || ""} activated.`,
        });
      } else {
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Ignored",
          reference_type: "Unknown",
          reference_id: giftCardId,
          amount: paidTotal,
          summary: `The gift card was already ${card.status}, so nothing changed.`,
        });
      }
      return Response.json({ received: true });
    }

    // Banquet (BEO) deposit paid through a payment link staff sent from Kitchen.
    if (meta.banquet_beo_id) {
      const beoId = meta.banquet_beo_id;
      const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
      const charged = round2(Number(meta.banquet_amount) || 0);
      const total = round2(Number(meta.banquet_total) || 0);

      let record = null;
      try {
        const found = await db.entities.BanquetPayment.filter({ beo_id: beoId }, { limit: 1 });
        record = (found.items || found || [])[0] || null;
      } catch (lookupErr) {
        console.error("stripe-event-deposit-webhook: banquet lookup failed", { beoId, message: lookupErr?.message });
      }
      if (!record) {
        record = await db.entities.BanquetPayment.create({
          beo_id: beoId,
          beo_number: meta.banquet_beo_number || "",
          event_name: meta.banquet_event_name || "",
          client_name: meta.banquet_client_name || "",
          event_date: meta.banquet_event_date || "",
          total_amount: total,
          amount_paid: 0,
        });
      }

      // Idempotent per payment, the same way reservations are handled.
      if (paymentId && record.stripe_payment_id === paymentId) {
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Ignored",
          reference_type: "Banquet",
          reference_id: beoId,
          amount: charged,
          summary: "This banquet payment was already recorded, so it was not applied again.",
        });
        return Response.json({ received: true, alreadyRecorded: true });
      }

      const paid = round2((Number(record.amount_paid) || 0) + charged);
      const knownTotal = round2(Number(record.total_amount) || total);
      const status = knownTotal > 0 && paid >= knownTotal - 0.005 ? "Paid" : paid > 0 ? "Partial" : "Unpaid";

      // Every payment keeps its own line in the event's history, and is posted
      // onto the BEO in the Ledger so the two balances agree.
      const ledgerSynced = await postLedgerPayment({
        apiKey: secrets.get("JTAP_KITCHEN_API_KEY"),
        beoId,
        beoNumber: record.beo_number || meta.banquet_beo_number || "",
        payment: { amount: charged, method: "Card (Stripe)", reference: paymentId || "" },
      });
      const history = Array.isArray(record.payments) ? record.payments : [];

      await db.entities.BanquetPayment.update(record.id, {
        amount_paid: paid,
        deposit_status: status,
        last_payment_at: new Date().toISOString(),
        stripe_payment_id: paymentId,
        payment_link_status: "Paid",
        payments: [
          ...history,
          paymentEntry({
            amount: charged,
            method: "Card (Stripe)",
            reference: paymentId || "",
            source: "Stripe",
            ledgerSynced,
          }),
        ],
        ...(knownTotal <= 0 && total > 0 ? { total_amount: total } : {}),
      });
      // Receipt to the client, from the details saved when the link was created.
      await sendBanquetReceipt(base44, {
        to: record.client_email,
        clientName: record.client_name || meta.banquet_client_name,
        eventName: record.event_name || meta.banquet_event_name,
        functionDate: record.event_date || meta.banquet_event_date,
        beoNumber: record.beo_number || meta.banquet_beo_number,
        amount: charged,
        method: "Card (Stripe)",
        total: knownTotal,
        paidToDate: paid,
        remaining: Math.max(0, round2(knownTotal - paid)),
      });
      console.log("stripe-event-deposit-webhook: banquet payment recorded", { beoId, charged, paid, status });
      await logEvent(db, {
        event_type: event.type,
        event_id: event.id || "",
        status: "Processed",
        reference_type: "Banquet",
        reference_id: beoId,
        amount: charged,
        summary: `Payment received on ${meta.banquet_beo_number || beoId} — $${paid.toFixed(2)} paid of $${knownTotal.toFixed(2)}.`,
      });
      return Response.json({ received: true });
    }

    // Route by metadata: reservation_id → reservation deposit, inquiry_id → event deposit.
    if (meta.reservation_id) {
      const reservationId = meta.reservation_id;
      let reservation = null;
      try {
        reservation = await db.entities.Reservation.get(reservationId);
      } catch (lookupErr) {
        console.error("stripe-event-deposit-webhook: reservation lookup failed", { reservationId, message: lookupErr?.message });
      }
      if (!reservation) {
        console.error("stripe-event-deposit-webhook: reservation not found", reservationId);
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Needs Attention",
          reference_type: "Reservation",
          reference_id: reservationId,
          amount: Number(meta.deposit_amount) || 0,
          summary: "A payment succeeded but the reservation it belongs to no longer exists, so the deposit was not applied.",
          error_message: `Reservation ${reservationId} not found`,
        });
        return Response.json({ error: "Reservation not found" }, { status: 404 });
      }
      // Idempotent per payment: a redelivered or resent event for a payment
      // already recorded on this reservation (including one staff reconciled
      // by hand) must never be added to the balance a second time.
      if (paymentId && reservation.stripe_payment_id === paymentId) {
        console.log("stripe-event-deposit-webhook: payment already recorded, skipping", { reservationId, paymentId });
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Ignored",
          reference_type: "Reservation",
          reference_id: reservationId,
          amount: Number(meta.deposit_amount) || 0,
          summary: "This payment was already recorded on the reservation, so it was not applied again.",
        });
        return Response.json({ received: true, alreadyRecorded: true });
      }
      if (reservation.deposit_status === "Unpaid") {
        // Large parties (over 25 guests) are not auto-confirmed: once the
        // non-refundable fee + deposit is paid, the booking goes to the
        // restaurant manager for approval.
        const isLargeParty = Number(reservation.large_party_fee) > 0;
        // Record what the guest just paid so a recorded total keeps an accurate balance.
        const charged = Number(meta.deposit_amount) || Number(reservation.deposit_amount) || 0;
        const total = Number(reservation.total_amount) || 0;
        const amountPaid = Math.round(((Number(reservation.amount_paid) || 0) + charged) * 100) / 100;
        // A part payment leaves the rest of the balance collectible.
        const fullyPaid = total <= 0 || amountPaid >= total - 0.005;
        const paymentFields = {
          deposit_status: fullyPaid ? "Paid" : "Unpaid",
          stripe_payment_id: paymentId,
          amount_paid: amountPaid,
          ...(total > 0 ? { deposit_amount: Math.max(0, Math.round((total - amountPaid) * 100) / 100) } : {}),
        };
        await db.entities.Reservation.update(reservationId, isLargeParty ? {
          ...paymentFields,
          status: "Pending Approval",
        } : {
          ...paymentFields,
          status: "Confirmed",
          confirmed_at: new Date().toISOString(),
        });
        console.log("stripe-event-deposit-webhook: reservation deposit paid", { reservationId, isLargeParty });
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Processed",
          reference_type: "Reservation",
          reference_id: reservationId,
          amount: charged,
          summary: isLargeParty
            ? "Payment received — the large party was sent to a manager for approval."
            : "Payment received and the reservation confirmed.",
        });
        if (isLargeParty) {
          try {
            await notifyLargePartyApproval(base44, { ...reservation, deposit_status: "Paid" }, resolveAppUrl(req));
          } catch (mailErr) {
            console.error("stripe-event-deposit-webhook: approval notification failed", mailErr.message);
          }
        }
      } else {
        console.log("stripe-event-deposit-webhook: reservation already processed", { reservationId, status: reservation.deposit_status });
        await logEvent(db, {
          event_type: event.type,
          event_id: event.id || "",
          status: "Ignored",
          reference_type: "Reservation",
          reference_id: reservationId,
          amount: Number(meta.deposit_amount) || 0,
          summary: `The reservation was already marked ${reservation.deposit_status}, so nothing changed.`,
        });
      }
      return Response.json({ received: true });
    }

    const inquiryId = meta.inquiry_id || refId;
    if (!inquiryId) {
      console.error("stripe-event-deposit-webhook: session missing deposit reference", { id: session && session.id });
      await logEvent(db, {
        event_type: event.type,
        event_id: event.id || "",
        status: "Needs Attention",
        reference_type: "Unknown",
        amount: Number(meta.deposit_amount) || 0,
        summary: "A payment succeeded but the checkout carried no reservation or inquiry reference, so it could not be applied.",
        error_message: `Checkout session ${(session && session.id) || "unknown"} has no deposit reference`,
      });
      return Response.json({ error: "No deposit reference on session" }, { status: 400 });
    }

    let inquiry = null;
    try {
      inquiry = await db.entities.EventCenterInquiry.get(inquiryId);
    } catch (lookupErr) {
      console.error("stripe-event-deposit-webhook: inquiry lookup failed", { inquiryId, message: lookupErr?.message });
    }
    if (!inquiry) {
      console.error("stripe-event-deposit-webhook: inquiry not found", inquiryId);
      await logEvent(db, {
        event_type: event.type,
        event_id: event.id || "",
        status: "Needs Attention",
        reference_type: "Event Inquiry",
        reference_id: inquiryId,
        amount: Number(meta.deposit_amount) || 0,
        summary: "A payment succeeded but the event inquiry it belongs to no longer exists, so the deposit was not applied.",
        error_message: `Event inquiry ${inquiryId} not found`,
      });
      return Response.json({ error: "Inquiry not found" }, { status: 404 });
    }

    // Idempotent: only act while unpaid. Stripe may redeliver the same event.
    if (inquiry.deposit_status === "Unpaid") {
      await db.entities.EventCenterInquiry.update(inquiryId, {
        deposit_status: "Paid",
        status: "New",
        stripe_payment_id: paymentId,
      });
      try {
        await sendEventDepositEmail(base44, inquiry, Number(inquiry.deposit_amount || 0));
      } catch (mailErr) {
        console.error("stripe-event-deposit-webhook: confirmation email failed", mailErr.message);
      }
      await logEvent(db, {
        event_type: event.type,
        event_id: event.id || "",
        status: "Processed",
        reference_type: "Event Inquiry",
        reference_id: inquiryId,
        amount: Number(inquiry.deposit_amount || 0),
        summary: "Deposit received and the event inquiry marked paid.",
      });
    } else {
      console.log("stripe-event-deposit-webhook: inquiry already processed", { inquiryId, status: inquiry.deposit_status });
      await logEvent(db, {
        event_type: event.type,
        event_id: event.id || "",
        status: "Ignored",
        reference_type: "Event Inquiry",
        reference_id: inquiryId,
        amount: Number(inquiry.deposit_amount || 0),
        summary: `The inquiry deposit was already ${inquiry.deposit_status}, so nothing changed.`,
      });
    }

    return Response.json({ received: true });
  } catch (err) {
    console.error("stripe-event-deposit-webhook: unhandled error", err);
    return Response.json({ error: "Internal error" }, { status: 500 });
  }
}