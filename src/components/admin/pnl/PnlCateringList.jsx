import { usd } from "./pnlFormat";

export default function PnlCateringList({ catering }) {
  const { month, year } = catering;

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h3 className="font-heading text-lg font-semibold">Catering &amp; banquet</h3>
        <p className="font-body text-xs text-muted-foreground mt-0.5">
          {month.events} event{month.events === 1 ? "" : "s"} this month · {month.guests} guests ·{" "}
          {usd(month.contracted)} contracted · {usd(month.balance)} still due
        </p>
      </div>

      {month.rows.length === 0 ? (
        <p className="font-body text-sm text-muted-foreground px-5 py-8 text-center">No catering or banquet events booked for this month.</p>
      ) : (
        <div className="divide-y divide-border">
          {month.rows.map((row) => (
            <div key={row.id} className="px-5 py-3 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-body text-sm font-medium truncate">{row.event_name}</p>
                <p className="font-body text-xs text-muted-foreground truncate">
                  {row.client_name} · {row.event_date} · {row.guest_count} guests
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-body text-sm font-semibold">{usd(row.contracted)}</p>
                <p className="font-body text-xs text-muted-foreground">
                  {row.balance > 0 ? `${usd(row.balance)} due` : "Paid in full"}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="px-5 py-4 border-t border-border bg-muted/40">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-body text-xs">
          <div>
            <p className="text-muted-foreground">Non-card catering cash</p>
            <p className="font-semibold text-sm">{usd(month.offlineCash)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Booked, year to date</p>
            <p className="font-semibold text-sm">{usd(year.contracted)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Collected, year to date</p>
            <p className="font-semibold text-sm">{usd(year.collected)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Still owed, year to date</p>
            <p className="font-semibold text-sm">{usd(year.balance)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}