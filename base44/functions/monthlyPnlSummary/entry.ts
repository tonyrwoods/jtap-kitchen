// Monthly P&L summary — base44/functions/monthlyPnlSummary/entry.ts
//
// One report for a calendar month (America/Chicago), built from what the app
// actually records:
//   • Revenue collected through Stripe, split by what was sold. Read from the
//     checkout sessions the app creates, so the amount is exactly what the
//     guest was charged.
//   • Stripe fees and refunds, when the API key may read charges. The app's key
//     is a restricted key; without "Charges: read" those two lines are reported
//     as unavailable instead of being guessed.
//   • Catering / banquet money taken outside Stripe (cash, check, ACH recorded
//     by staff), plus the catering booked for the month and what is still owed.
//   • Costs the app records: vendor payments marked paid in the month.
//   • Year to date, and an annual projection from the months so far.
//
// Called by the page (admin) and by the "Monthly P&L Summary" workflow, which
// passes month: "last" and send_email: true.

import { createClientFromRequest } from "npm:@base44/sdk@0.8.52";
import { secrets } from "base44:runtime";
import { sendTransactionalEmail } from "../../shared/sendTransactionalEmail.js";
import { esc } from "../../shared/escapeHtml.js";
import { businessDay, localMidnight } from "../../shared/revenueReport.js";

const CATEGORY_LABELS = {
  takeout_order: "Takeout & Catering Orders",
  table_payment: "Dine-In Table Payments",
  event_ticket: "Ticketed Events",
  gift_card: "Gift Cards (a balance owed until used)",
  banquet: "Banquet & Event Center Deposits",
  event_inquiry: "Event Center Deposits",
  reservation_deposit: "Reservation Deposits",
  other: "Other Payments",
};

function categoryOf(metadata) {
  const meta = metadata || {};
  if (meta.kind && CATEGORY_LABELS[meta.kind]) return meta.kind;
  if (meta.banquet_beo_id) return "banquet";
  if (meta.inquiry_id) return "event_inquiry";
  if (meta.reservation_id) return "reservation_deposit";
  return "other";
}

function money(cents) {
  return Math.round(Number(cents) || 0) / 100;
}

function previousMonth(month) {
  const [year, mm] = month.split("-").map(Number);
  return mm === 1 ? `${year - 1}-12` : `${year}-${String(mm - 1).padStart(2, "0")}`;
}

function monthBounds(month) {
  const [year, mm] = month.split("-").map(Number);
  const nextMonth = mm === 12 ? `${year + 1}-01` : `${year}-${String(mm + 1).padStart(2, "0")}`;
  return { startIso: localMidnight(`${month}-01`), endIso: localMidnight(`${nextMonth}-01`), year };
}

function seconds(iso) {
  return Math.floor(Date.parse(iso) / 1000);
}

async function stripeGet(path, secretKey) {
  const res = await fetch(`https://api.stripe.com${path}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`Stripe ${path.split("?")[0]} failed (${res.status})`);
    err.status = res.status;
    err.detail = body.slice(0, 300);
    throw err;
  }
  return res.json();
}

// The app's own checkouts, as paid sessions. This is the amount the guest paid.
async function fetchPaidSessions(secretKey, fromIso, toIso) {
  const sessions = [];
  let startingAfter = null;

  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      limit: "100",
      "created[gte]": String(seconds(fromIso)),
      "created[lt]": String(seconds(toIso)),
    });
    if (startingAfter) params.set("starting_after", startingAfter);
    const data = await stripeGet(`/v1/checkout/sessions?${params.toString()}`, secretKey);
    const batch = Array.isArray(data.data) ? data.data : [];
    sessions.push(...batch.filter((s) => s.payment_status === "paid"));
    if (!data.has_more || batch.length === 0) break;
    startingAfter = batch[batch.length - 1].id;
  }
  return sessions;
}

// Fees and refunds live on charges. A restricted key without "Charges: read"
// cannot see them, so this returns available: false rather than zeroes.
async function fetchFeesAndRefunds(secretKey, fromIso, toIso) {
  try {
    let fees = 0;
    let refunds = 0;
    let startingAfter = null;

    for (let page = 0; page < 20; page++) {
      const params = new URLSearchParams({
        limit: "100",
        "created[gte]": String(seconds(fromIso)),
        "created[lt]": String(seconds(toIso)),
        "expand[]": "data.balance_transaction",
      });
      if (startingAfter) params.set("starting_after", startingAfter);
      const data = await stripeGet(`/v1/charges?${params.toString()}`, secretKey);
      const batch = Array.isArray(data.data) ? data.data : [];
      for (const charge of batch) {
        if (charge.status !== "succeeded") continue;
        const bt = charge.balance_transaction;
        fees += bt && typeof bt === "object" ? Number(bt.fee) || 0 : 0;
        refunds += Number(charge.amount_refunded) || 0;
      }
      if (!data.has_more || batch.length === 0) break;
      startingAfter = batch[batch.length - 1].id;
    }

    return { available: true, fees: money(fees), refunds: money(refunds) };
  } catch (err) {
    if (err.status !== 403 && err.status !== 401) {
      console.error("monthlyPnlSummary: charge lookup failed", err.detail || err.message);
    }
    return { available: false, fees: 0, refunds: 0 };
  }
}

function summarizeSessions(sessions, extras) {
  const byCategory = new Map();
  let gross = 0;

  for (const session of sessions) {
    const amount = Number(session.amount_total) || 0;
    const key = categoryOf(session.metadata);
    if (!byCategory.has(key)) byCategory.set(key, { key, label: CATEGORY_LABELS[key], count: 0, gross: 0 });
    const row = byCategory.get(key);
    row.count += 1;
    row.gross += amount;
    gross += amount;
  }

  const categories = [...byCategory.values()]
    .map((row) => ({ ...row, gross: money(row.gross) }))
    .sort((a, b) => b.gross - a.gross);

  const grossUsd = money(gross);
  const net = Math.round((grossUsd - extras.refunds - extras.fees) * 100) / 100;

  return {
    categories,
    count: sessions.length,
    gross: grossUsd,
    fees: extras.fees,
    refunds: extras.refunds,
    feesAvailable: extras.available,
    net: extras.available ? net : grossUsd,
  };
}

// ---- Base44 Payments (Wix) -------------------------------------------------
// Before the Stripe switch, takeout, table and gift card checkouts were taken
// through Base44 Payments. Those charges live in Base44Purchase, not Stripe, so
// they are read separately and reported beside the Stripe numbers.
const BASE44_LABELS = {
  takeout: "Takeout & Catering Orders",
  tablepayment: "Dine-In Table Payments",
  event: "Ticketed Events",
  giftcard: "Gift Cards (a balance owed until used)",
  other: "Other Payments",
};

function base44Category(productId) {
  const prefix = String(productId || "").split(":")[0];
  return BASE44_LABELS[prefix] ? prefix : "other";
}

function inRange(value, startIso, endIso) {
  if (!value) return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && time >= Date.parse(startIso) && time < Date.parse(endIso);
}

function summarizeBase44Purchases(purchases, startIso, endIso) {
  const paid = purchases.filter((p) => p.status === "paid" && inRange(p.paidAt || p.created_date, startIso, endIso));
  const byCategory = new Map();
  let gross = 0;

  for (const purchase of paid) {
    const key = base44Category(purchase.productId);
    if (!byCategory.has(key)) byCategory.set(key, { key, label: BASE44_LABELS[key], count: 0, gross: 0 });
    const row = byCategory.get(key);
    const amount = Number(purchase.amount) || 0;
    row.count += 1;
    row.gross += amount;
    gross += amount;
  }

  // A purchase marked canceled in the month is money given back.
  const refunds = purchases
    .filter((p) => p.status === "canceled" && inRange(p.canceledAt, startIso, endIso))
    .reduce((total, p) => total + (Number(p.amount) || 0), 0);

  const categories = [...byCategory.values()]
    .map((row) => ({ ...row, gross: money(row.gross * 100) }))
    .sort((a, b) => b.gross - a.gross);

  const grossUsd = money(gross * 100);
  const refundsUsd = money(refunds * 100);

  return {
    categories,
    count: paid.length,
    gross: grossUsd,
    refunds: refundsUsd,
    net: Math.round((grossUsd - refundsUsd) * 100) / 100,
  };
}

function isStripePayment(payment) {
  return String(payment.method || "").toLowerCase().includes("stripe");
}

function banquetSnapshot(records, month, year) {
  const inPeriod = (value, prefix) => typeof value === "string" && value.startsWith(prefix);

  const eventsThisMonth = records.filter((r) => inPeriod(r.event_date, month));
  const eventsThisYear = records.filter((r) => inPeriod(r.event_date, String(year)));

  const sum = (rows, field) => rows.reduce((total, r) => total + (Number(r[field]) || 0), 0);
  const balanceOf = (rows) => rows.reduce((total, r) => total + Math.max(0, (Number(r.total_amount) || 0) - (Number(r.amount_paid) || 0)), 0);

  // Catering cash that did NOT come through Stripe — card payments already sit
  // in the Stripe numbers, so counting them here would double up.
  const offlineCash = (prefix) => records.reduce((total, r) => {
    const payments = Array.isArray(r.payments) ? r.payments : [];
    return total + payments
      .filter((p) => inPeriod(p.date, prefix) && !isStripePayment(p))
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  }, 0);

  return {
    month: {
      events: eventsThisMonth.length,
      guests: sum(eventsThisMonth, "guest_count"),
      contracted: money(sum(eventsThisMonth, "total_amount") * 100),
      collected: money(sum(eventsThisMonth, "amount_paid") * 100),
      balance: money(balanceOf(eventsThisMonth) * 100),
      offlineCash: money(offlineCash(month) * 100),
      rows: eventsThisMonth
        .map((r) => ({
          id: r.id,
          event_name: r.event_name || r.beo_number || "Banquet event",
          client_name: r.client_name || "",
          event_date: r.event_date || "",
          guest_count: Number(r.guest_count) || 0,
          contracted: Number(r.total_amount) || 0,
          collected: Number(r.amount_paid) || 0,
          balance: Math.max(0, (Number(r.total_amount) || 0) - (Number(r.amount_paid) || 0)),
        }))
        .sort((a, b) => a.event_date.localeCompare(b.event_date)),
    },
    year: {
      events: eventsThisYear.length,
      contracted: money(sum(eventsThisYear, "total_amount") * 100),
      collected: money(sum(eventsThisYear, "amount_paid") * 100),
      balance: money(balanceOf(eventsThisYear) * 100),
      offlineCash: money(offlineCash(String(year)) * 100),
    },
  };
}

function vendorCosts(payments, prefix) {
  const paid = payments.filter((p) =>
    typeof p.paid_date === "string" &&
    p.paid_date.startsWith(prefix) &&
    String(p.status || "").toLowerCase().startsWith("paid")
  );
  return { count: paid.length, amount: money(paid.reduce((total, p) => total + (Number(p.amount) || 0), 0) * 100) };
}

function usd(value) {
  return `$${(Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function monthLabel(month) {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function paymentBlock(title, data, note) {
  const rows = data.categories.map((c) => `
    <tr>
      <td style="padding:9px 0;font-size:14px;border-bottom:1px solid #eee;">${esc(c.label)}</td>
      <td style="padding:9px 0;font-size:14px;text-align:right;border-bottom:1px solid #eee;">${c.count}</td>
      <td style="padding:9px 0;font-size:14px;text-align:right;border-bottom:1px solid #eee;white-space:nowrap;">${usd(c.gross)}</td>
    </tr>`).join("");

  const detail = data.feesAvailable === true
    ? `<tr><td style="padding:6px 0;font-size:14px;color:#555;">Processing fees</td><td style="padding:6px 0;font-size:14px;text-align:right;">-${usd(data.fees)}</td></tr>
       <tr><td style="padding:6px 0;font-size:14px;color:#555;">Refunds</td><td style="padding:6px 0;font-size:14px;text-align:right;">-${usd(data.refunds)}</td></tr>`
    : `<tr><td style="padding:6px 0;font-size:12px;color:#999;">${esc(note || "")}</td></tr>`;

  return `<h3 style="font-size:16px;margin:28px 0 10px;">${esc(title)}</h3>
      <table style="width:100%;border-collapse:collapse;">
        <tr style="color:#78736d;font-size:12px;text-transform:uppercase;letter-spacing:1px;">
          <td style="padding:0 0 6px;">Category</td>
          <td style="padding:0 0 6px;text-align:right;">Paid</td>
          <td style="padding:0 0 6px;text-align:right;">Collected</td>
        </tr>
        ${rows || `<tr><td colspan="3" style="padding:12px 0;font-size:14px;color:#78736d;">No payments in this month.</td></tr>`}
      </table>
      <table style="width:100%;border-collapse:collapse;margin-top:10px;">
        <tr><td style="padding:6px 0;font-size:14px;font-weight:bold;">Gross collected (${data.count} payments)</td><td style="padding:6px 0;font-size:14px;text-align:right;font-weight:bold;">${usd(data.gross)}</td></tr>
        ${detail}
        <tr><td style="padding:8px 0 0;font-size:15px;font-weight:bold;border-top:1px solid #eee;">Net</td><td style="padding:8px 0 0;font-size:15px;text-align:right;font-weight:bold;border-top:1px solid #eee;">${usd(data.net)}</td></tr>
      </table>`;
}

function buildEmail(report) {

  const cateringRows = report.catering.month.rows.slice(0, 12).map((r) => `
    <tr>
      <td style="padding:8px 0;font-size:13px;border-bottom:1px solid #eee;">${esc(r.event_name)}<br><span style="color:#999;font-size:12px;">${esc(r.client_name)} · ${esc(r.event_date)} · ${r.guest_count} guests</span></td>
      <td style="padding:8px 0;font-size:13px;text-align:right;border-bottom:1px solid #eee;white-space:nowrap;">${usd(r.contracted)}<br><span style="color:#999;font-size:12px;">${usd(r.balance)} due</span></td>
    </tr>`).join("");

  return `<!DOCTYPE html>
<html><body style="font-family:Georgia,serif;background:#faf9f7;padding:40px 20px;color:#1a1a1a;margin:0;">
  <div style="max-width:640px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e8e0d5;">
    <div style="background:#1a1a1a;padding:32px;text-align:center;">
      <h1 style="color:#c89b4f;font-size:24px;margin:0;letter-spacing:2px;">JTAP Kitchen</h1>
      <p style="color:#999;font-size:13px;margin:8px 0 0;letter-spacing:2px;text-transform:uppercase;">P&amp;L Summary · ${esc(report.label)}</p>
    </div>
    <div style="padding:36px;">
      <h2 style="font-size:22px;margin:0 0 6px;">${esc(report.label)} at a glance</h2>
      <p style="color:#78736d;font-size:14px;line-height:1.6;margin:0 0 24px;">Money collected through Stripe and Base44 Payments, plus catering taken outside both, minus the costs this app records.</p>

      <table style="width:100%;border-collapse:collapse;margin:0 0 8px;">
        <tr>
          <td style="padding:0 8px 0 0;width:50%;"><div style="background:#f5f3f0;border-radius:12px;padding:16px;">
            <p style="margin:0;font-size:12px;color:#78736d;text-transform:uppercase;letter-spacing:1px;">Net revenue</p>
            <p style="margin:6px 0 0;font-size:24px;font-weight:bold;">${usd(report.month.revenueNet)}</p>
          </div></td>
          <td style="padding:0 0 0 8px;width:50%;"><div style="background:#f5f3f0;border-radius:12px;padding:16px;">
            <p style="margin:0;font-size:12px;color:#78736d;text-transform:uppercase;letter-spacing:1px;">Contribution</p>
            <p style="margin:6px 0 0;font-size:24px;font-weight:bold;color:${report.month.contribution >= 0 ? "#15803d" : "#b91c1c"};">${usd(report.month.contribution)}</p>
          </div></td>
        </tr>
      </table>

      ${paymentBlock("Stripe payments", report.stripe, "Processing fees and refunds are not included yet: the app's Stripe key needs Charges: read permission.")}
      ${paymentBlock("Base44 Payments", report.base44Payments, "Platform fees are not included in this figure.")}

      <h3 style="font-size:16px;margin:28px 0 10px;">Catering &amp; banquet</h3>
      <p style="margin:0 0 10px;font-size:14px;line-height:1.7;">
        ${report.catering.month.events} event${report.catering.month.events === 1 ? "" : "s"} booked for this month
        (${report.catering.month.guests} guests) worth <strong>${usd(report.catering.month.contracted)}</strong>,
        with <strong>${usd(report.catering.month.balance)}</strong> still due.<br>
        Non-card catering payments recorded this month: <strong>${usd(report.catering.month.offlineCash)}</strong>.
      </p>
      ${cateringRows ? `<table style="width:100%;border-collapse:collapse;">${cateringRows}</table>` : ""}

      <h3 style="font-size:16px;margin:28px 0 10px;">Costs recorded in the app</h3>
      <p style="margin:0 0 6px;font-size:14px;line-height:1.7;">Vendor payments marked paid: <strong>${usd(report.costs.month.vendorPayments)}</strong> (${report.costs.month.vendorCount} payment${report.costs.month.vendorCount === 1 ? "" : "s"}).</p>
      <p style="margin:0;font-size:12px;color:#999;line-height:1.6;">Labor, rent, utilities and sales tax remitted are not tracked in this app, so they are not in the contribution figure.</p>

      <h3 style="font-size:16px;margin:28px 0 10px;">Year to date and projection</h3>
      <table style="width:100%;border-collapse:collapse;">
        <tr><td style="padding:6px 0;font-size:14px;color:#555;">Net revenue, ${esc(report.ytd.throughLabel)}</td><td style="padding:6px 0;font-size:14px;text-align:right;font-weight:bold;">${usd(report.ytd.revenueNet)}</td></tr>
        <tr><td style="padding:6px 0;font-size:14px;color:#555;">Catering booked, year to date</td><td style="padding:6px 0;font-size:14px;text-align:right;font-weight:bold;">${usd(report.ytd.cateringContracted)}</td></tr>
        <tr><td style="padding:6px 0;font-size:14px;color:#555;">Vendor costs, year to date</td><td style="padding:6px 0;font-size:14px;text-align:right;font-weight:bold;">${usd(report.ytd.vendorCosts)}</td></tr>
        <tr><td style="padding:10px 0 0;font-size:15px;font-weight:bold;border-top:1px solid #eee;">Projected full-year revenue (${report.ytd.monthsElapsed} month${report.ytd.monthsElapsed === 1 ? "" : "s"} so far)</td><td style="padding:10px 0 0;font-size:15px;text-align:right;font-weight:bold;border-top:1px solid #eee;">${usd(report.projection.annualRevenue)}</td></tr>
      </table>

      <a href="${esc(report.appUrl)}/admin/pnl" style="display:inline-block;margin:26px 0 0;padding:13px 26px;background:#c89b4f;color:#1a1a1a;text-decoration:none;border-radius:24px;font-size:14px;font-weight:bold;">Open the P&amp;L dashboard</a>

      <p style="color:#999;font-size:12px;line-height:1.6;margin:24px 0 0;border-top:1px solid #eee;padding-top:16px;">Sent automatically each month. Amounts are in USD and cover ${esc(report.label)} in Central time.</p>
    </div>
  </div>
</body></html>`;
}

export default async function(req) {
  try {
    if (req.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: "Sign in required" }, { status: 401 });
    if (user.role !== "admin") {
      return Response.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const stripeSecret = secrets.get("STRIPE_SECRET_KEY");
    if (!stripeSecret) {
      console.error("monthlyPnlSummary: STRIPE_SECRET_KEY not set");
      return Response.json({ error: "Stripe is not configured for this app." }, { status: 500 });
    }

    const body = await req.json().catch(() => ({}));
    const today = businessDay(new Date());
    const thisMonth = today.slice(0, 7);
    const requested = String(body.month || "");
    // "last" is what the monthly job asks for: the month that just ended.
    const month = requested === "last"
      ? previousMonth(thisMonth)
      : /^\d{4}-\d{2}$/.test(requested) ? requested : thisMonth;
    const { startIso, endIso, year } = monthBounds(month);
    const yearStartIso = localMidnight(`${year}-01-01`);
    const nowIso = new Date().toISOString();

    const db = base44.asServiceRole;
    const [monthSessions, yearSessions, monthExtras, yearExtras, purchases, banquets, vendorPayments] = await Promise.all([
      fetchPaidSessions(stripeSecret, startIso, endIso),
      fetchPaidSessions(stripeSecret, yearStartIso, nowIso),
      fetchFeesAndRefunds(stripeSecret, startIso, endIso),
      fetchFeesAndRefunds(stripeSecret, yearStartIso, nowIso),
      db.entities.Base44Purchase.list("-created_date", 500),
      db.entities.BanquetPayment.list("-event_date", 500),
      db.entities.VendorPayment.list("-paid_date", 500),
    ]);

    const stripe = summarizeSessions(monthSessions, monthExtras);
    const stripeYear = summarizeSessions(yearSessions, yearExtras);
    const base44Payments = summarizeBase44Purchases(purchases, startIso, endIso);
    const base44PaymentsYear = summarizeBase44Purchases(purchases, yearStartIso, nowIso);
    const catering = banquetSnapshot(banquets, month, year);
    const costsMonth = vendorCosts(vendorPayments, month);
    const costsYear = vendorCosts(vendorPayments, String(year));

    const monthsElapsed = Number(today.slice(5, 7));
    const revenueNet = Math.round((stripe.net + base44Payments.net + catering.month.offlineCash) * 100) / 100;
    const contribution = Math.round((revenueNet - costsMonth.amount) * 100) / 100;
    const ytdRevenue = Math.round((stripeYear.net + base44PaymentsYear.net + catering.year.offlineCash) * 100) / 100;
    const annualize = (value) => Math.round((value / monthsElapsed) * 12 * 100) / 100;

    const report = {
      month,
      label: monthLabel(month),
      generatedAt: nowIso,
      appUrl: req.headers.get("x-base44-app-url") || Deno.env.get("APP_URL") || "https://jtapkitchen.com",
      stripe,
      base44Payments,
      catering,
      costs: { month: { vendorPayments: costsMonth.amount, vendorCount: costsMonth.count } },
      month: { revenueNet, costs: costsMonth.amount, contribution },
      ytd: {
        monthsElapsed,
        throughLabel: `January–${monthLabel(month).split(" ")[0]}`,
        stripeNet: stripeYear.net,
        stripeGross: stripeYear.gross,
        base44Net: base44PaymentsYear.net,
        cateringContracted: catering.year.contracted,
        cateringCollected: catering.year.collected,
        cateringBalance: catering.year.balance,
        offlineCateringCash: catering.year.offlineCash,
        vendorCosts: costsYear.amount,
        revenueNet: ytdRevenue,
        contribution: Math.round((ytdRevenue - costsYear.amount) * 100) / 100,
      },
      projection: {
        annualRevenue: annualize(ytdRevenue),
        annualCosts: annualize(costsYear.amount),
        annualContribution: annualize(ytdRevenue - costsYear.amount),
        method: `Year-to-date net revenue ÷ ${monthsElapsed} month${monthsElapsed === 1 ? "" : "s"} × 12`,
      },
    };

    let emailed = 0;
    if (body.send_email) {
      const admins = await db.entities.User.filter({ role: "admin" });
      const html = buildEmail(report);
      const subject = `P&L Summary — ${report.label}`;
      for (const admin of admins) {
        if (!admin.email) continue;
        try {
          await sendTransactionalEmail(base44, { to: admin.email, subject, body: html, from_name: "JTAP Kitchen" });
          emailed += 1;
        } catch (mailErr) {
          console.error("monthlyPnlSummary: email failed", { to: admin.email, message: mailErr?.message });
        }
      }
    }

    return Response.json({ ...report, emailed });
  } catch (error) {
    console.error("monthlyPnlSummary: failed", error);
    return Response.json({ error: error.message || "Could not build the P&L summary" }, { status: 500 });
  }
}