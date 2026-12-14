// Fulfillment for the app's own paid orders: takeout tickets and pay-at-table bills.
// Shared by the Stripe webhook that confirms these payments, so the money, the
// kitchen ticket, the receipt email and the loyalty points all stay in one place.

import { sendTransactionalEmail } from "./sendTransactionalEmail.js";
import { esc } from "./escapeHtml.js";

const DEFAULT_TAX_RATE = 9.25;

async function resolveTaxRate(db) {
  try {
    const page = await db.entities.AppSettings.filter({}, { limit: 1 });
    const settings = page.items?.[0] || page?.[0];
    if (settings?.tax_rate) return Number(settings.tax_rate);
  } catch (err) {
    console.error("orderPaymentFulfillment: tax rate lookup failed", err?.message);
  }
  return DEFAULT_TAX_RATE;
}

// Takeout: send the ticket to the kitchen FIRST — a mail problem must never hold up food.
// Idempotent: only acts while the order is still unpaid.
export async function fulfillTakeoutOrder(base44, db, orderId, { buyerEmail = null, paidTotal = 0, paymentRef = null } = {}) {
  const order = await db.entities.Order.get(orderId);
  if (!order) throw new Error(`Order ${orderId} not found`);
  if (order.payment_status !== "unpaid") {
    return { applied: false, reason: "already paid" };
  }

  await db.entities.Order.update(orderId, {
    payment_status: "paid",
    status: "New",
    ...(paymentRef ? { stripe_payment_id: paymentRef } : {}),
  });

  if (buyerEmail) {
    try {
      await sendTakeoutReceiptEmail(base44, order, buyerEmail, paidTotal);
    } catch (mailErr) {
      console.error("orderPaymentFulfillment: takeout receipt email failed", mailErr?.message);
    }
    // Online takeout earns TapRoom points exactly like a counter order.
    try {
      await awardTakeoutLoyaltyPoints(db, order, buyerEmail, paidTotal);
    } catch (loyaltyErr) {
      console.error("orderPaymentFulfillment: takeout loyalty points failed", loyaltyErr?.message);
    }
  }

  return { applied: true };
}

// Pay-at-table: the guest paid the whole bill for the table, so every unpaid
// order at that table is settled together and one receipt covers them all.
export async function fulfillTablePayment(base44, db, tableNumber, { buyerEmail = null, paidTotal = 0, paymentRef = null } = {}) {
  const page = await db.entities.Order.filter(
    { table_number: tableNumber, payment_status: "unpaid" },
    { limit: 100 }
  );
  const orders = page.items || [];
  if (orders.length === 0) {
    return { applied: false, reason: "no unpaid orders at this table" };
  }

  // Build the receipt before flipping the orders, since the flip changes the query.
  let receiptSubtotal = 0;
  const receiptItems = [];
  for (const order of orders) {
    for (const item of (order.items || [])) {
      const lineTotal = (Number(item.unit_price) || 0) * (Number(item.quantity) || 0);
      receiptItems.push({ name: item.name, quantity: item.quantity, line_total: lineTotal });
      receiptSubtotal += lineTotal;
    }
  }

  for (const order of orders) {
    await db.entities.Order.update(order.id, {
      payment_status: "paid",
      ...(paymentRef ? { stripe_payment_id: paymentRef } : {}),
    });
  }

  if (buyerEmail) {
    try {
      await sendTableReceiptEmail(
        base44,
        buyerEmail,
        tableNumber,
        receiptItems,
        receiptSubtotal,
        paidTotal,
        await resolveTaxRate(db)
      );
    } catch (mailErr) {
      console.error("orderPaymentFulfillment: table receipt email failed", mailErr?.message);
    }
  }

  return { applied: true, orders: orders.length };
}

// Online takeout earns TapRoom points on the same 1-point-per-dollar basis as a
// counter order. Guests without a membership earn nothing.
export async function awardTakeoutLoyaltyPoints(db, order, email, paidTotal) {
  const points = Math.floor(paidTotal);
  if (points < 1) return;
  const matches = await db.entities.TapRoomMember.filter({ email });
  const member = matches?.[0];
  if (!member) return;

  const today = new Date().toISOString().split("T")[0];
  const newBalance = (Number(member.points_balance) || 0) + points;
  await db.entities.TapRoomMember.update(member.id, {
    points_balance: newBalance,
    total_points_earned: (Number(member.total_points_earned) || 0) + points,
    total_spend: (Number(member.total_spend) || 0) + paidTotal,
    current_year_spend: (Number(member.current_year_spend) || 0) + paidTotal,
    total_visits: (Number(member.total_visits) || 0) + 1,
    last_visit_date: today,
  });
  await db.entities.PointsActivity.create({
    member_id: member.id,
    member_name: member.guest_name,
    member_email: member.email,
    transaction_type: "Earn",
    points,
    balance_after: newBalance,
    trigger: "purchase",
    spend_amount: paidTotal,
    description: `Online takeout order ${String(order.id || "").slice(-6).toUpperCase()}`,
    transaction_date: today,
  });
}

// Paid takeout order: tells the guest their order is in the kitchen and what they paid.
export async function sendTakeoutReceiptEmail(base44, order, to, chargedTotal) {
  const items = order.items || [];
  const subtotal = items.reduce(
    (sum, i) => sum + (Number(i.unit_price) || 0) * (Number(i.quantity) || 1),
    0
  );
  const paid = chargedTotal > 0 ? chargedTotal : subtotal;
  const taxAmount = Math.max(0, Math.round((paid - subtotal) * 100) / 100);
  const pickupName = String(order.pickup_name || order.customer_name || "there").split(" ")[0];
  const confirmationNo = (order.id || "").slice(-6).toUpperCase();

  const itemRows = items.map((item) =>
    `<tr>
      <td style="padding:6px 0;font-size:14px;">${esc(String(item.quantity))}× ${esc(item.name)}</td>
      <td style="padding:6px 0 6px 12px;font-size:14px;text-align:right;white-space:nowrap;">$${((Number(item.unit_price) || 0) * (Number(item.quantity) || 1)).toFixed(2)}</td>
    </tr>`
  ).join("");

  const subject = "Order Confirmed — JTAP Kitchen Pickup";
  const body = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:32px;text-align:center;">
      <h1 style="color:#C89B4F;font-size:24px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1>
      <p style="color:#999;font-size:13px;margin:8px 0 0;letter-spacing:2px;text-transform:uppercase;">Pickup Order Confirmed</p>
    </div>
    <div style="padding:40px 36px;">
      <h2 style="font-size:22px;margin:0 0 8px;">Thanks, ${esc(pickupName)}!</h2>
      <p style="color:#555;line-height:1.7;margin:0 0 24px;">Your payment went through and your order is in the kitchen. We'll have it ready for pickup shortly.</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 20px;">${itemRows}</table>
      <div style="background:#f5f3f0;border-radius:12px;padding:20px;">
        ${taxAmount > 0 ? `<div style="display:flex;justify-content:space-between;font-size:14px;margin:0 0 8px;"><span>Subtotal</span><span>$${subtotal.toFixed(2)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:14px;margin:0 0 8px;"><span>Sales Tax</span><span>$${taxAmount.toFixed(2)}</span></div>` : ""}
        <div style="display:flex;justify-content:space-between;font-size:18px;font-weight:bold;"><span>Total Paid</span><span>$${paid.toFixed(2)}</span></div>
      </div>
      ${order.pickup_phone ? `<p style="margin:16px 0 0;font-size:14px;color:#555;">We'll call ${esc(order.pickup_phone)} when it's ready.</p>` : ""}
      <p style="margin:16px 0 0;font-size:13px;color:#777;font-family:monospace;">Confirmation #: ${confirmationNo}</p>
      <p style="color:#999;font-size:12px;line-height:1.6;margin:16px 0 0;border-top:1px solid #eee;padding-top:16px;">JTAP Kitchen &middot; Memphis, TN &middot; info@jtapkitchen.com &middot; 901-213-8085</p>
    </div>
  </div>
</body></html>`;
  await sendTransactionalEmail(base44, { to, subject, body, from_name: "JTAP Kitchen" });
}

export async function sendTableReceiptEmail(base44, to, tableNumber, items, subtotal, chargedTotal, taxRate = DEFAULT_TAX_RATE) {
  const taxAmount = subtotal * taxRate / 100;
  const tipAmount = Math.max(0, chargedTotal - subtotal - taxAmount);
  const confirmationNo = `T${tableNumber}-${Date.now().toString(36).slice(-5).toUpperCase()}`;

  const itemRows = items.map((item) =>
    `<tr>
      <td style="padding:6px 0;font-size:14px;">${esc(String(item.quantity))}× ${esc(item.name)}</td>
      <td style="padding:6px 0 6px 12px;font-size:14px;text-align:right;white-space:nowrap;">$${Number(item.line_total).toFixed(2)}</td>
    </tr>`
  ).join("");

  const subject = `JTAP Kitchen Receipt — Table ${tableNumber}`;
  const body = `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:32px;text-align:center;">
      <h1 style="color:#C89B4F;font-size:24px;margin:0;letter-spacing:1px;">JTAP Kitchen</h1>
      <p style="color:#999;font-size:13px;margin:8px 0 0;letter-spacing:2px;text-transform:uppercase;">Payment Receipt</p>
    </div>
    <div style="padding:40px 36px;">
      <p style="color:#555;line-height:1.7;margin:0 0 20px;font-size:14px;">Thank you for dining with us! Your payment for <strong>Table ${tableNumber}</strong> has been received.</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 20px;">${itemRows}</table>
      <div style="background:#f5f3f0;border-radius:12px;padding:20px;">
        <div style="display:flex;justify-content:space-between;margin:0 0 8px;font-size:14px;"><span>Subtotal</span><span>$${subtotal.toFixed(2)}</span></div>
        <div style="display:flex;justify-content:space-between;margin:0 0 8px;font-size:14px;"><span>Tax (${taxRate}%)</span><span>$${taxAmount.toFixed(2)}</span></div>
        ${tipAmount > 0 ? `<div style="display:flex;justify-content:space-between;margin:0 0 8px;font-size:14px;"><span>Gratuity</span><span>$${tipAmount.toFixed(2)}</span></div>` : ""}
        <div style="display:flex;justify-content:space-between;border-top:1px solid #ddd;padding-top:10px;margin-top:4px;font-size:18px;font-weight:bold;"><span>Total Paid</span><span>$${chargedTotal.toFixed(2)}</span></div>
      </div>
      <p style="margin:16px 0 0;font-size:13px;color:#777;font-family:monospace;">Confirmation #: ${confirmationNo}</p>
      <p style="color:#999;font-size:12px;line-height:1.6;margin:16px 0 0;border-top:1px solid #eee;padding-top:16px;">JTAP Kitchen &middot; Memphis, TN &middot; info@jtapkitchen.com &middot; 901-554-4431</p>
    </div>
  </div>
</body></html>`;
  await sendTransactionalEmail(base44, { to, subject, body, from_name: "JTAP Kitchen" });
}