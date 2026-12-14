import { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";

// One BanquetPayment record per event, keyed by the Ledger beo_id, so the
// Banquet Payments tab and the Reservations list always read the same numbers.
// Until staff record their own figures, the contract total and deposit paid
// default to the amounts already on the BEO in the Ledger.

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const paymentStatusFor = (total, paid) => {
  if (!(Number(paid) > 0)) return "Unpaid";
  if (Number(total) > 0 && Number(paid) >= Number(total) - 0.005) return "Paid";
  return "Partial";
};

const daysUntil = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return null;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const a = Date.parse(`${today}T12:00:00Z`);
  const b = Date.parse(`${iso}T12:00:00Z`);
  return Math.round((b - a) / 86400000);
};

export default function useBanquetPayments() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [eventsRes, payments] = await Promise.all([
      base44.functions.invoke("banquetEvents", { op: "list" }),
      base44.entities.BanquetPayment.list("-created_date", 500),
    ]);
    if (eventsRes.data?.error) throw new Error(eventsRes.data.error);

    const byBeo = new Map((payments || []).map((p) => [p.beo_id, p]));

    return (eventsRes.data?.events || []).map((ev) => {
      const pay = byBeo.get(ev.beo_id) || null;
      const total = round2(pay?.total_amount) || round2(ev.totals?.total);
      const paid = round2(pay?.amount_paid) || round2(ev.billing?.deposit_paid);
      return {
        ...ev,
        payment: pay,
        guest_count: ev.guests?.guaranteed ?? ev.guests?.expected ?? 0,
        total_amount: total,
        amount_paid: paid,
        balance: Math.max(0, round2(total - paid)),
        status_label: pay?.deposit_status === "Refunded" ? "Refunded" : paymentStatusFor(total, paid),
        refundable_deposit_waived: Boolean(pay?.refundable_deposit_waived),
        payment_notes: pay?.notes || "",
        payments: Array.isArray(pay?.payments) ? pay.payments : [],
        payment_link_status: pay?.payment_link_status || "None",
        payment_link_url: pay?.payment_link_url || "",
        payment_link_amount: round2(pay?.payment_link_amount),
        payment_link_sent_at: pay?.payment_link_sent_at || "",
        payment_link_expires_at: pay?.payment_link_expires_at || "",
        reminders_sent: Array.isArray(pay?.reminders_sent) ? pay.reminders_sent : [],
        last_reminder_at: pay?.last_reminder_at || "",
        client_phone: ev.client_phone || "",
        guarantee_deadline: pay?.guarantee_deadline || ev.guests?.guarantee_deadline || "",
        guarantee_token: pay?.guarantee_token || "",
        guarantee_link_sent_at: pay?.guarantee_link_sent_at || "",
        milestones: Array.isArray(pay?.milestones) ? pay.milestones : [],
        guaranteed_count: Number(pay?.guaranteed_count) || 0,
        guarantee_confirmed_at: pay?.guarantee_confirmed_at || "",
        days_out: daysUntil(ev.function_date),
      };
    });
  }, []);

  useEffect(() => {
    load()
      .then(setRows)
      .catch((err) =>
        setError(err?.response?.data?.error || err.message || "Could not load banquet payments")
      )
      .finally(() => setLoading(false));
  }, [load]);

  const refresh = async () => {
    const list = await load();
    setRows(list);
    return list;
  };

  const savePayment = async (row, updates) => {
    const identity = {
      beo_id: row.beo_id,
      beo_number: row.beo_number,
      event_name: row.event_name,
      client_name: row.client_name,
      event_date: row.function_date,
      guest_count: row.guest_count,
    };
    if (row.payment?.id) {
      await base44.entities.BanquetPayment.update(row.payment.id, { ...identity, ...updates });
    } else {
      await base44.entities.BanquetPayment.create({ ...identity, ...updates });
    }
    await refresh();
  };

  // Records money actually received: appends to the payment history, moves the
  // paid amount forward and posts the payment to the Ledger.
  const recordPayment = async (row, entry) => {
    const res = await base44.functions.invoke("banquetRecordPayment", {
      beo_id: row.beo_id,
      beo_number: row.beo_number,
      event_name: row.event_name,
      client_name: row.client_name,
      client_email: row.client_email,
      client_phone: row.client_phone,
      function_date: row.function_date,
      guest_count: row.guest_count,
      total_amount: row.total_amount,
      amount: entry.amount,
      method: entry.method,
      reference: entry.reference,
      note: entry.note,
      is_refund: Boolean(entry.is_refund),
    });
    if (res.data?.error) throw new Error(res.data.error);
    await refresh();
    return res.data;
  };

  return { rows, loading, error, refresh, savePayment, recordPayment };
}