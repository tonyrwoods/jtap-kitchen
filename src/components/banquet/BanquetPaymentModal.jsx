import { useState } from "react";
import { X, Loader2, DollarSign, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { paymentStatusFor, round2 } from "@/hooks/useBanquetPayments";
import { paymentStatusMeta, formatBanquetDate } from "@/lib/banquetStatus";

export default function BanquetPaymentModal({ row, onClose, savePayment }) {
  const [total, setTotal] = useState(row.total_amount ? String(row.total_amount) : "");
  const [payAmount, setPayAmount] = useState("");
  const [notes, setNotes] = useState(row.payment_notes || "");
  const [busy, setBusy] = useState(false);

  const totalNum = round2(total);
  const status = paymentStatusFor(totalNum, row.amount_paid);
  const meta = paymentStatusMeta(status);
  const balance = Math.max(0, round2(totalNum - row.amount_paid));

  const persist = async (updates, message) => {
    setBusy(true);
    try {
      await savePayment(row, updates);
      toast.success(message);
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "Could not save payment");
    }
    setBusy(false);
  };

  const saveDetails = () =>
    persist({ total_amount: totalNum, deposit_status: status, notes }, "Payment details saved");

  const recordPayment = () => {
    const amount = round2(payAmount);
    if (!(amount > 0)) {
      toast.error("Enter the amount received");
      return;
    }
    const paid = round2(row.amount_paid + amount);
    persist(
      {
        total_amount: totalNum,
        amount_paid: paid,
        deposit_status: paymentStatusFor(totalNum, paid),
        last_payment_at: new Date().toISOString(),
        notes,
      },
      `Payment of $${amount.toFixed(2)} recorded`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-2xl p-6 w-full max-w-md my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-heading text-lg font-semibold flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-primary" /> Banquet payment
            </h3>
            <p className="font-body text-xs text-muted-foreground mt-1">
              {row.client_name} · {row.event_name} · {formatBanquetDate(row.function_date)}
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded-lg transition-colors" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-1.5 font-body text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Contract total</span>
            <span className="font-medium">${totalNum.toFixed(2)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Paid to date</span>
            <span className="font-medium">${row.amount_paid.toFixed(2)}</span>
          </div>
          <div className="flex justify-between gap-4 pt-1.5 border-t border-border">
            <span className="font-semibold">Balance</span>
            <span className="font-semibold">${balance.toFixed(2)}</span>
          </div>
          <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${meta.className}`}>
            {meta.label}
          </span>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="font-body text-xs text-muted-foreground mb-1 block">Contract total ($)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              placeholder="0.00"
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div>
            <label className="font-body text-xs text-muted-foreground mb-1 block">Record a payment ($)</label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="Amount received"
                className="flex-1 border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <button
                onClick={recordPayment}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-primary-foreground font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Record
              </button>
            </div>
          </div>
          <div>
            <label className="font-body text-xs text-muted-foreground mb-1 block">Payment notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Deposit terms, balance due date, refundable amount…"
              className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        <div className="flex gap-2 mt-5">
          <button
            onClick={saveDetails}
            disabled={busy}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 border border-border rounded-full font-body text-sm font-semibold hover:bg-muted transition-colors disabled:opacity-50"
          >
            Save details
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-full font-body text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}