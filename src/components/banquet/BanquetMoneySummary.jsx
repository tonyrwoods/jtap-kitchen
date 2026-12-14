import { Wallet, Receipt } from "lucide-react";

// Money for a banquet event, exactly as it stands in the JTAP Ledger.
// Read-only on purpose: payments are recorded in the Ledger, not in Kitchen.
const money = (v) =>
  v === null || v === undefined || v === "" || Number.isNaN(Number(v))
    ? "—"
    : `$${Number(v).toFixed(2)}`;

const fmtDate = (d) => {
  if (!d) return "—";
  const dt = new Date(`${d}T12:00:00`);
  return Number.isNaN(dt.getTime())
    ? d
    : dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

function Stat({ label, value, accent }) {
  return (
    <div className="rounded-xl border border-border bg-muted/30 px-4 py-3">
      <p className="font-body text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`font-heading text-lg font-bold ${accent || "text-foreground"}`}>{value}</p>
    </div>
  );
}

function Line({ label, value, strong }) {
  return (
    <div className="flex items-center justify-between font-body text-sm py-1">
      <span className={strong ? "font-semibold" : "text-muted-foreground"}>{label}</span>
      <span className={strong ? "font-semibold" : ""}>{value}</span>
    </div>
  );
}

export default function BanquetMoneySummary({ event }) {
  const totals = event.totals || {};
  const billing = event.billing || {};
  const payments = Array.isArray(billing.payments) ? billing.payments : [];

  if (!event.totals && !event.billing) return null;

  const pct = (v) => (v === null || v === undefined ? "" : ` (${Number(v)}%)`);
  const balance = Number(totals.balance_due) || 0;

  return (
    <section className="rounded-2xl border border-border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <Wallet className="w-4 h-4 text-primary" />
          <h2 className="font-heading text-base font-semibold">Money</h2>
        </div>
        <p className="font-body text-xs text-muted-foreground">Recorded in JTAP Ledger — read only</p>
      </div>

      <div className="p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Stat label="Event total" value={money(totals.total)} />
          <Stat label="Deposit paid" value={money(billing.deposit_paid)} />
          <Stat
            label="Balance due"
            value={money(totals.balance_due)}
            accent={balance > 0 ? "text-amber-700" : "text-green-700"}
          />
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <h3 className="font-body text-[11px] uppercase tracking-wide text-muted-foreground mb-2">
              How the total breaks down
            </h3>
            <div className="rounded-xl border border-border px-4 py-2">
              <Line label="Food & beverage subtotal" value={money(totals.subtotal)} />
              <Line label={`Service charge${pct(billing.service_charge_pct)}`} value={money(totals.service_charge)} />
              {Number(billing.room_fee) > 0 && <Line label="Room fee" value={money(billing.room_fee)} />}
              <Line label={`Sales tax${pct(billing.tax_pct)}`} value={money(totals.tax)} />
              <div className="border-t border-border mt-1 pt-1">
                <Line label="Total" value={money(totals.total)} strong />
                <Line label="Deposit paid" value={money(billing.deposit_paid)} />
                <Line label="Balance due" value={money(totals.balance_due)} strong />
              </div>
            </div>
            {billing.payment_terms && (
              <p className="font-body text-xs text-muted-foreground mt-2 leading-relaxed">{billing.payment_terms}</p>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2">
              <Receipt className="w-3.5 h-3.5 text-primary" />
              <h3 className="font-body text-[11px] uppercase tracking-wide text-muted-foreground">
                Payments received
              </h3>
            </div>
            {payments.length === 0 ? (
              <p className="font-body text-sm text-muted-foreground">No payments recorded yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left">
                  <thead className="bg-muted/50">
                    <tr className="font-body text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2 font-semibold">Method</th>
                      <th className="px-3 py-2 font-semibold">Reference</th>
                      <th className="px-3 py-2 font-semibold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p, i) => (
                      <tr key={i} className="border-t border-border align-top">
                        <td className="px-3 py-2 font-body text-sm">{fmtDate(p.paid_on)}</td>
                        <td className="px-3 py-2 font-body text-sm capitalize">{p.method || "—"}</td>
                        <td className="px-3 py-2 font-body text-sm">
                          {p.reference || "—"}
                          {p.notes && (
                            <span className="block font-body text-xs text-muted-foreground mt-0.5">{p.notes}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-body text-sm font-semibold text-right">{money(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}