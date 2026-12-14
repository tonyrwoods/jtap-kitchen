import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, History } from "lucide-react";
import { formatBanquetDate } from "@/lib/banquetStatus";

const METHODS = ["Card (Stripe)", "Card (in person)", "Cash", "Check", "Bank transfer", "Other"];

// Every payment received on a banquet, newest first, plus a short form to
// record one by hand (cash, check, a card taken in the room).
export default function BanquetPaymentHistory({ row, recordPayment, onRecorded }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(METHODS[0]);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [refund, setRefund] = useState(false);
  const [busy, setBusy] = useState(false);

  const payments = Array.isArray(row.payments) ? [...row.payments].reverse() : [];
  const value = Math.round((Number(amount) || 0) * 100) / 100;
  const valid = value > 0;
  const unsynced = payments.filter((p) => p.ledger_synced === false).length;

  const inputCls =
    "w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await recordPayment(row, { amount: value, method, reference, note, is_refund: refund });
      toast.success(
        refund ? `Refund of $${value.toFixed(2)} recorded` : `Payment of $${value.toFixed(2)} recorded`
      );
      setAmount("");
      setReference("");
      setNote("");
      onRecorded?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "Could not record the payment");
    }
    setBusy(false);
  };

  return (
    <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="font-body text-sm font-semibold flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          Payment history
        </p>
        <span className="font-body text-xs text-muted-foreground">{payments.length} payment{payments.length === 1 ? "" : "s"}</span>
      </div>

      {payments.length > 0 ? (
        <ul className="space-y-2">
          {payments.map((p, i) => (
            <li key={`${p.date}-${i}`} className="flex items-start justify-between gap-3 bg-card border border-border rounded-lg px-3 py-2">
              <div className="min-w-0">
                <p className={`font-body text-sm font-medium ${Number(p.amount) < 0 ? "text-destructive" : ""}`}>
                  {Number(p.amount) < 0
                    ? `- $${Math.abs(Number(p.amount)).toFixed(2)}`
                    : `$${Number(p.amount || 0).toFixed(2)}`}
                </p>
                <p className="font-body text-xs text-muted-foreground">
                  {formatBanquetDate(p.date)} · {p.method || "—"}
                  {p.reference ? ` · ${p.reference}` : ""}
                </p>
                {p.note && <p className="font-body text-xs text-muted-foreground italic">{p.note}</p>}
              </div>
              <div className="text-right shrink-0">
                <span className="font-body text-[11px] text-muted-foreground">{p.source || "Staff"}</span>
                {p.ledger_synced === false && (
                  <p className="font-body text-[11px] text-amber-800">Not on Ledger</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="font-body text-xs text-muted-foreground">No payments recorded yet.</p>
      )}

      {unsynced > 0 && (
        <p className="font-body text-[11px] text-muted-foreground">
          {unsynced} payment{unsynced === 1 ? "" : "s"} kept here but not yet posted to the Ledger BEO.
        </p>
      )}

      <form onSubmit={submit} className="space-y-2 pt-2 border-t border-border">
        <p className="font-body text-xs font-semibold text-muted-foreground uppercase tracking-wide">Record a payment</p>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            step="0.01"
            min="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount ($)"
            aria-label="Amount received"
            className={inputCls}
          />
          <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method" className={inputCls}>
            {METHODS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Check # / confirmation"
            aria-label="Reference"
            className={inputCls}
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note"
            aria-label="Note"
            className={inputCls}
          />
        </div>
        <label className="flex items-center gap-2 font-body text-xs text-muted-foreground cursor-pointer select-text">
          <input
            type="checkbox"
            checked={refund}
            onChange={(e) => setRefund(e.target.checked)}
            className="w-3.5 h-3.5"
          />
          Refund — money returned to the client
        </label>
        <button
          type="submit"
          disabled={busy || !valid}
          className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full font-body text-sm font-semibold disabled:opacity-50 ${refund ? "border border-destructive text-destructive hover:bg-destructive/5" : "border border-primary text-primary hover:bg-primary/5"}`}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {busy
            ? "Recording…"
            : valid
              ? `Record $${value.toFixed(2)} ${refund ? "refund" : "payment"}`
              : refund ? "Record refund" : "Record payment"}
        </button>
      </form>
    </div>
  );
}