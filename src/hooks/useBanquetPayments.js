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

  return { rows, loading, error, refresh, savePayment };
}