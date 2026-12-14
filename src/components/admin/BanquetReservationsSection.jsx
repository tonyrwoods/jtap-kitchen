import { useState } from "react";
import { CalendarRange } from "lucide-react";
import useBanquetPayments from "@/hooks/useBanquetPayments";
import BanquetPaymentRow from "@/components/banquet/BanquetPaymentRow";
import BanquetPaymentModal from "@/components/banquet/BanquetPaymentModal";

// Banquet events shown right inside the Reservations list, so payment for them is
// handled in the same place as reservation deposits.
export default function BanquetReservationsSection({ onOpenTab }) {
  const { rows, loading, error, savePayment } = useBanquetPayments();
  const [managing, setManaging] = useState(null);

  if (loading || error || rows.length === 0) return null;

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-heading text-base font-semibold flex items-center gap-2">
          <CalendarRange className="w-4 h-4 text-primary" />
          Banquet Events
        </h3>
        <button
          onClick={onOpenTab}
          className="font-body text-xs text-primary hover:underline"
        >
          Open Banquet Payments →
        </button>
      </div>

      {rows.map((row) => (
        <BanquetPaymentRow key={row.beo_id} row={row} onManage={() => setManaging(row)} />
      ))}

      {managing && (
        <BanquetPaymentModal
          row={managing}
          onClose={() => setManaging(null)}
          savePayment={savePayment}
        />
      )}
    </div>
  );
}