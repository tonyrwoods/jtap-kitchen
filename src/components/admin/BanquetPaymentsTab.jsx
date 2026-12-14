import { useState } from "react";
import { Loader2, AlertCircle, Wallet } from "lucide-react";
import useBanquetPayments from "@/hooks/useBanquetPayments";
import BanquetPaymentRow from "@/components/banquet/BanquetPaymentRow";
import BanquetPaymentModal from "@/components/banquet/BanquetPaymentModal";
import BanquetBalancesDue from "@/components/banquet/BanquetBalancesDue";

function SummaryCard({ label, value, tone }) {
  return (
    <div className="bg-card border border-border rounded-2xl p-5">
      <p className="font-body text-sm text-muted-foreground">{label}</p>
      <p className={`font-heading text-2xl font-bold ${tone || "text-foreground"}`}>${value.toFixed(2)}</p>
    </div>
  );
}

export default function BanquetPaymentsTab() {
  const { rows, loading, error, savePayment, recordPayment } = useBanquetPayments();
  const [managing, setManaging] = useState(null);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4 flex items-start gap-2">
        <AlertCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
        <p className="font-body text-sm text-red-800">{error}</p>
      </div>
    );
  }

  const contracted = rows.reduce((sum, r) => sum + r.total_amount, 0);
  const collected = rows.reduce((sum, r) => sum + r.amount_paid, 0);
  const outstanding = rows.reduce((sum, r) => sum + r.balance, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard label="Contracted" value={contracted} />
        <SummaryCard label="Collected" value={collected} tone="text-green-700" />
        <SummaryCard label="Outstanding" value={outstanding} tone="text-amber-800" />
      </div>

      <BanquetBalancesDue rows={rows} onManage={(row) => setManaging(row)} />

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center">
          <Wallet className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
          <p className="font-body text-sm text-muted-foreground">
            No banquet events to collect payment for yet.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <BanquetPaymentRow key={row.beo_id} row={row} onManage={() => setManaging(row)} />
          ))}
        </div>
      )}

      {managing && (
        <BanquetPaymentModal
          row={managing}
          onClose={() => setManaging(null)}
          savePayment={savePayment}
          recordPayment={recordPayment}
          onRecorded={() => setManaging(null)}
        />
      )}
    </div>
  );
}