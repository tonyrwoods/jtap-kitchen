import { usd } from "./pnlFormat";

// One card payment block. Used for both providers: Stripe checkouts and the
// older Base44 Payments purchases, so neither kind of money goes unseen.
export default function PnlRevenueTable({ title, subtitle, data, note }) {
  if (!data) return null;
  const hasFeeDetail = data.feesAvailable === true;

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h3 className="font-heading text-lg font-semibold">{title}</h3>
        <p className="font-body text-xs text-muted-foreground mt-0.5">{subtitle}</p>
      </div>

      {data.categories.length === 0 ? (
        <p className="font-body text-sm text-muted-foreground px-5 py-8 text-center">No payments in this month.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm font-body">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                <th className="text-left font-medium px-5 py-2">Category</th>
                <th className="text-right font-medium px-3 py-2">Paid</th>
                <th className="text-right font-medium px-5 py-2">Collected</th>
              </tr>
            </thead>
            <tbody>
              {data.categories.map((row) => (
                <tr key={row.key} className="border-t border-border">
                  <td className="px-5 py-2.5">{row.label}</td>
                  <td className="px-3 py-2.5 text-right text-muted-foreground">{row.count}</td>
                  <td className="px-5 py-2.5 text-right font-medium">{usd(row.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-5 py-3 border-t border-border bg-muted/40 space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-body text-sm">Gross collected ({data.count} payments)</span>
          <span className="font-body text-sm font-semibold">{usd(data.gross)}</span>
        </div>
        {hasFeeDetail ? (
          <>
            <div className="flex items-center justify-between">
              <span className="font-body text-sm text-muted-foreground">Processing fees</span>
              <span className="font-body text-sm">-{usd(data.fees)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-sm text-muted-foreground">Refunds</span>
              <span className="font-body text-sm">-{usd(data.refunds)}</span>
            </div>
          </>
        ) : (
          <p className="font-body text-xs text-muted-foreground">{note}</p>
        )}
        <div className="flex items-center justify-between pt-1 border-t border-border">
          <span className="font-body text-sm font-semibold">Net</span>
          <span className="font-heading text-base font-bold">{usd(data.net)}</span>
        </div>
      </div>
    </div>
  );
}