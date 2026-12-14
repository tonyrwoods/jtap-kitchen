import { CalendarDays, Users, ChevronRight } from "lucide-react";
import { paymentStatusMeta, formatBanquetDate } from "@/lib/banquetStatus";
import { nextMilestone } from "./BanquetPaymentSchedule";

const LINK_STATUS = {
  Sent: { label: "Link sent · waiting", className: "bg-amber-100 text-amber-800" },
  Created: { label: "Link ready (not sent)", className: "bg-blue-100 text-blue-800" },
  Paid: { label: "Link paid", className: "bg-green-100 text-green-800" },
  Expired: { label: "Link expired", className: "bg-muted text-muted-foreground" },
};

// One banquet event shown as a payment row — used in both the Reservations list
// and the Banquet Payments tab so the two views never drift apart.
export default function BanquetPaymentRow({ row, onManage }) {
  const meta = paymentStatusMeta(row.status_label);
  const link = LINK_STATUS[row.payment_link_status];
  const next = nextMilestone(row);

  return (
    <div className="bg-card border border-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-blue-100 text-blue-700">
            Banquet
          </span>
          <p className="font-body font-semibold">{row.client_name || "—"}</p>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${meta.className}`}>
            {meta.label}
          </span>
          {link && (
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${link.className}`}>
              {link.label}
            </span>
          )}
        </div>
        <p className="font-body text-sm text-muted-foreground mt-0.5">
          {row.event_name} · {row.beo_number}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 font-body text-sm text-muted-foreground mt-1">
          <span className="flex items-center gap-1">
            <CalendarDays className="w-3.5 h-3.5" />
            {formatBanquetDate(row.function_date)}
            {row.start_time ? ` · ${row.start_time}` : ""}
          </span>
          <span className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {row.guest_count} guests
          </span>
        </div>
        <p className="font-body text-xs mt-1 text-muted-foreground">
          Total ${row.total_amount.toFixed(2)} · Paid ${row.amount_paid.toFixed(2)} · Balance{" "}
          <span className={row.balance > 0 ? "font-semibold text-amber-800" : "font-semibold text-green-700"}>
            ${row.balance.toFixed(2)}
          </span>
          {next ? ` · Next: ${next.label} $${next.amount.toFixed(2)}${next.due_date ? ` due ${formatBanquetDate(next.due_date)}` : ""}` : ""}
          {row.guaranteed_count ? ` · Final count ${row.guaranteed_count} confirmed` : ""}
          {row.payments?.length ? ` · ${row.payments.length} payment${row.payments.length === 1 ? "" : "s"} on file` : ""}
          {row.refundable_deposit_waived ? " · Refundable deposit waived" : ""}
          {row.payment_notes ? ` · ${row.payment_notes}` : ""}
        </p>
      </div>

      <button
        onClick={onManage}
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full border border-primary/40 text-primary font-body text-sm font-medium hover:bg-primary/5 transition-colors shrink-0"
      >
        Manage payment
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}