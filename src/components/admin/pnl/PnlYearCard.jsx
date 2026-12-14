import { usd } from "./pnlFormat";

export default function PnlYearCard({ data }) {
  const { ytd, projection } = data;
  const rows = [
    { label: `Net revenue, ${ytd.throughLabel}`, value: usd(ytd.revenueNet) },
    { label: "Stripe net, year to date", value: usd(ytd.stripeNet) },
    { label: "Catering booked, year to date", value: usd(ytd.cateringContracted) },
    { label: "Catering still owed", value: usd(ytd.cateringBalance) },
    { label: "Vendor costs, year to date", value: usd(ytd.vendorCosts) },
    { label: "Contribution, year to date", value: usd(ytd.contribution) },
  ];

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h3 className="font-heading text-lg font-semibold">Year to date &amp; projection</h3>
        <p className="font-body text-xs text-muted-foreground mt-0.5">{projection.method}</p>
      </div>

      <div className="px-5 py-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4 py-2 border-b border-border last:border-0">
            <span className="font-body text-sm text-muted-foreground">{row.label}</span>
            <span className="font-body text-sm font-medium">{row.value}</span>
          </div>
        ))}
      </div>

      <div className="px-5 py-4 bg-muted/40 border-t border-border space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-body text-sm font-semibold">Projected full-year revenue</span>
          <span className="font-heading text-xl font-bold">{usd(projection.annualRevenue)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="font-body text-sm text-muted-foreground">Projected full-year contribution</span>
          <span className="font-body text-sm font-semibold">{usd(projection.annualContribution)}</span>
        </div>
        <p className="font-body text-xs text-muted-foreground pt-2">
          Labor, rent, utilities and sales tax remitted are not tracked here, so contribution is revenue minus the vendor costs this app records.
        </p>
      </div>
    </div>
  );
}