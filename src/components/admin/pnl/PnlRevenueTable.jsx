import { usd } from "./pnlFormat";

export default function PnlRevenueTable({ stripe }) {
  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h3 className="font-heading text-lg font-semibold">Stripe payments</h3>
        <p className="font-body text-xs text-muted-foreground mt-0.5">
          What guests were actually charged at each app checkout.
        </p>
      </div>

      {stripe.categories.length === 0 ? (
        <p className="font-body text-sm text-muted-foreground px-5 py-8 text-center">No card payments in this month.</p>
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
              {stripe.categories.map((row) => (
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
          <span className="font-body text-sm">Gross collected ({stripe.count} payments)</span>
          <span className="font-body text-sm font-semibold">{usd(stripe.gross)}</span>
        </div>
        {stripe.feesAvailable ? (
          <>
            <div className="flex items-center justify-between">
              <span className="font-body text-sm text-muted-foreground">Stripe fees</span>
              <span className="font-body text-sm">-{usd(stripe.fees)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-body text-sm text-muted-foreground">Refunds</span>
              <span className="font-body text-sm">-{usd(stripe.refunds)}</span>
            </div>
          </>
        ) : (
          <p className="font-body text-xs text-muted-foreground">
            Stripe fees and refunds are not included yet — the app's Stripe key needs "Charges: read" permission.
          </p>
        )}
        <div className="flex items-center justify-between pt-1 border-t border-border">
          <span className="font-body text-sm font-semibold">Stripe net</span>
          <span className="font-heading text-base font-bold">{usd(stripe.net)}</span>
        </div>
      </div>
    </div>
  );
}