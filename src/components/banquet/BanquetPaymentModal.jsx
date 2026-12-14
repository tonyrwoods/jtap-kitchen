import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { paymentStatusFor, round2 } from "@/hooks/useBanquetPayments";
import { paymentStatusMeta, formatBanquetDate } from "@/lib/banquetStatus";
import BanquetPaymentRequest from "./BanquetPaymentRequest";
import BanquetGuaranteeRequest from "./BanquetGuaranteeRequest";
import BanquetPaymentSchedule from "./BanquetPaymentSchedule";
import BanquetPaymentHistory from "./BanquetPaymentHistory";

// Mirrors the payment block on the Reservations editor: total, amount paid,
// balance, refundable deposit waived and payment notes, saved by staff.
export default function BanquetPaymentModal({ row, onClose, savePayment, recordPayment, onRecorded }) {
  const [total, setTotal] = useState(row.total_amount ? String(row.total_amount) : "");
  const [paid, setPaid] = useState(row.amount_paid ? String(row.amount_paid) : "");
  const [waived, setWaived] = useState(Boolean(row.refundable_deposit_waived));
  const [notes, setNotes] = useState(row.payment_notes || "");
  const [busy, setBusy] = useState(false);

  const totalNum = round2(total);
  const paidNum = round2(paid);
  const balance = Math.max(0, round2(totalNum - paidNum));
  const status = paymentStatusFor(totalNum, paidNum);
  const meta = paymentStatusMeta(status);

  const inputCls =
    "w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";

  const handleSave = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updates = {
        total_amount: totalNum,
        amount_paid: paidNum,
        deposit_status: status,
        refundable_deposit_waived: waived,
        notes,
      };
      if (paidNum > round2(row.amount_paid)) updates.last_payment_at = new Date().toISOString();
      await savePayment(row, updates);
      toast.success("Payment details saved");
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "Could not save payment");
    }
    setBusy(false);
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
            <h3 className="font-heading text-lg font-semibold">Banquet Payment</h3>
            <p className="font-body text-xs text-muted-foreground mt-1">
              {row.client_name} · {row.event_name} · {formatBanquetDate(row.function_date)}
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded-lg transition-colors" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="rounded-lg bg-muted/40 border border-border p-3 space-y-3">
            <div className="flex items-center justify-between">
              <label className="font-body text-sm font-semibold">Payment</label>
              <span className="font-body text-xs text-muted-foreground">Recorded by staff</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-body text-xs text-muted-foreground mb-1 block">Contract Total ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                  className={inputCls}
                  placeholder="0.00"
                />
              </div>
              <div>
                <label className="font-body text-xs text-muted-foreground mb-1 block">Amount Paid ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={paid}
                  onChange={(e) => setPaid(e.target.value)}
                  className={inputCls}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="font-body text-xs text-muted-foreground">
                Balance due: <span className="font-semibold text-foreground">${balance.toFixed(2)}</span>
                {totalNum > 0 && balance <= 0 ? " · Paid in full" : ""}
              </p>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${meta.className}`}>
                {meta.label}
              </span>
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-text">
              <input
                type="checkbox"
                checked={waived}
                onChange={(e) => setWaived(e.target.checked)}
                className="w-4 h-4"
              />
              <span className="font-body text-sm">Refundable deposit waived</span>
            </label>

            <div>
              <label className="font-body text-xs text-muted-foreground mb-1 block">Deposit / payment notes</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputCls}
                placeholder="e.g. Non-refundable · balance due 14 days before event"
              />
            </div>
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {busy ? "Saving…" : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 border border-border rounded-full font-body text-sm"
            >
              Cancel
            </button>
          </div>
        </form>

        <BanquetPaymentSchedule row={row} savePayment={savePayment} />

        <BanquetPaymentRequest row={row} balance={balance} />

        <BanquetGuaranteeRequest row={row} />

        {recordPayment && (
          <BanquetPaymentHistory
            row={row}
            recordPayment={recordPayment}
            onRecorded={onRecorded}
          />
        )}
      </div>
    </div>
  );
}