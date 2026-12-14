import { TrendingUp, UtensilsCrossed, Receipt, PiggyBank } from "lucide-react";
import { usd } from "./pnlFormat";

const CARDS = [
  { key: "revenue", label: "Net revenue collected", icon: TrendingUp, tone: "bg-green-500", read: (d) => usd(d.month.revenueNet) },
  { key: "catering", label: "Catering booked this month", icon: UtensilsCrossed, tone: "bg-primary", read: (d) => usd(d.catering.month.contracted) },
  { key: "costs", label: "Vendor costs paid", icon: Receipt, tone: "bg-orange-500", read: (d) => usd(d.costs.month.vendorPayments) },
  { key: "contribution", label: "Contribution", icon: PiggyBank, tone: "bg-blue-500", read: (d) => usd(d.month.contribution) },
];

export default function PnlStatCards({ data }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {CARDS.map(({ key, label, icon: Icon, tone, read }) => (
        <div key={key} className="bg-card border border-border rounded-2xl p-5 flex items-center gap-4">
          <div className={`p-3 rounded-xl ${tone}`}>
            <Icon className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="font-body text-xs text-muted-foreground">{label}</p>
            <p className="font-heading text-xl font-bold text-foreground truncate">{read(data)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}