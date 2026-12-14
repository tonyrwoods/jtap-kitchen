import { AlertTriangle, ChevronRight } from "lucide-react";
import { formatBanquetDate } from "@/lib/banquetStatus";

const daysLabel = (days) => {
  if (days === null || days === undefined) return "";
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} past`;
  if (days === 0) return "today";
  return `${days} day${days === 1 ? "" : "s"} out`;
};

// Every banquet still owed money, soonest event first, so nothing drifts past
// its date unpaid.
export default function BanquetBalancesDue({ rows, onManage }) {
  const open = rows
    .filter((r) => r.balance > 0.005)
    .sort((a, b) => (a.days_out ?? 9999) - (b.days_out ?? 9999));

  if (open.length === 0) return null;

  const total = open.reduce((sum, r) => sum + r.balance, 0);
  const overdue = open.filter((r) => r.days_out !== null && r.days_out < 0).length;

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-body text-sm font-semibold text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Balances due
          <span className="font-normal text-amber-800">
            ({open.length} event{open.length === 1 ? "" : "s"}{overdue > 0 ? ` · ${overdue} past` : ""})
          </span>
        </p>
        <p className="font-heading text-lg font-bold text-amber-900">${total.toFixed(2)}</p>
      </div>

      <ul className="space-y-1.5">
        {open.map((row) => {
          const past = row.days_out !== null && row.days_out < 0;
          return (
            <li key={row.beo_id}>
              <button
                onClick={() => onManage(row)}
                className="w-full flex items-center justify-between gap-3 bg-card border border-border rounded-lg px-3 py-2 text-left hover:border-primary/40 transition-colors"
              >
                <span className="min-w-0">
                  <span className="font-body text-sm font-medium block truncate">
                    {row.client_name || "—"} · {row.event_name}
                  </span>
                  <span className="font-body text-xs text-muted-foreground">
                    {formatBanquetDate(row.function_date)}
                    {row.days_out !== null ? ` · ${daysLabel(row.days_out)}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className={`font-body text-sm font-semibold ${past ? "text-destructive" : "text-amber-800"}`}>
                    ${row.balance.toFixed(2)}
                  </span>
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}