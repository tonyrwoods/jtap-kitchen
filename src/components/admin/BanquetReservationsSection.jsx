import { useState } from "react";
import { CalendarRange, Loader2 } from "lucide-react";
import useBanquetPayments from "@/hooks/useBanquetPayments";
import BanquetPaymentRow from "@/components/banquet/BanquetPaymentRow";
import BanquetPaymentModal from "@/components/banquet/BanquetPaymentModal";

// Banquet events shown at the top of the Reservations list, so payment for them is
// handled in the same place as reservation deposits.
export default function BanquetReservationsSection({ onOpenTab }) {
  const { rows, loading, error, savePayment, recordPayment } = useBanquetPayments();
  const [managing, setManaging] = useState(null);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-heading text-base font-semibold flex items-center gap-2">
          <CalendarRange className="w-4 h-4 text-primary" />
          Banquet Events
          {!loading && !error && (
            <span className="font-body text-xs font-medium text-muted-foreground">({rows.length})</span>
          )}
        </h3>
        <button onClick={onOpenTab} className="font-body text-xs text-primary hover:underline">
          Open Banquet Payments →
        </button>
      </div>

      {loading && (
        <p className="font-body text-sm text-muted-foreground flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading banquet events…
        </p>
      )}

      {!loading && error && <p className="font-body text-sm text-destructive">{error}</p>}

      {!loading && !error && rows.length === 0 && (
        <p className="font-body text-sm text-muted-foreground">No banquet events scheduled.</p>
      )}

      {rows.map((row) => (
        <BanquetPaymentRow key={row.beo_id} row={row} onManage={() => setManaging(row)} />
      ))}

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