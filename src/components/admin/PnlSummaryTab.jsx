import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ChevronLeft, ChevronRight, Mail, Loader2 } from "lucide-react";
import { toast } from "sonner";
import PnlStatCards from "./pnl/PnlStatCards";
import PnlRevenueTable from "./pnl/PnlRevenueTable";
import PnlCateringList from "./pnl/PnlCateringList";
import PnlYearCard from "./pnl/PnlYearCard";
import { monthLabel, shiftMonth, currentMonth } from "./pnl/pnlFormat";

// Monthly P&L: Stripe payments + catering/banquet money − recorded vendor costs,
// with the year-to-date projection. Same report the monthly email sends.
export default function PnlSummaryTab() {
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [emailing, setEmailing] = useState(false);

  const thisMonth = currentMonth();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    base44.functions.invoke("monthlyPnlSummary", { month })
      .then((res) => {
        if (!alive) return;
        if (res.data?.error) setError(res.data.error);
        else setData(res.data);
      })
      .catch((err) => {
        if (alive) setError(err?.response?.data?.error || "Could not build the P&L summary.");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [month]);

  const emailReport = async () => {
    setEmailing(true);
    try {
      const res = await base44.functions.invoke("monthlyPnlSummary", { month, send_email: true });
      if (res.data?.error) toast.error(res.data.error);
      else toast.success(`Sent to ${res.data.emailed} admin${res.data.emailed === 1 ? "" : "s"}.`);
    } catch (err) {
      toast.error(err?.response?.data?.error || "Could not email the report.");
    }
    setEmailing(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-bold">Monthly P&amp;L</h2>
          <p className="font-body text-sm text-muted-foreground">Card payments, catering, and the yearly projection.</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMonth(shiftMonth(month, -1))}
            className="p-2 border border-border rounded-full hover:bg-muted transition-colors"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-body text-sm font-medium min-w-[130px] text-center">{monthLabel(month)}</span>
          <button
            onClick={() => setMonth(shiftMonth(month, 1))}
            disabled={month >= thisMonth}
            className="p-2 border border-border rounded-full hover:bg-muted transition-colors disabled:opacity-40"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={emailReport}
            disabled={emailing || loading || !data}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {emailing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            Email report
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" />
        </div>
      ) : error ? (
        <div className="bg-card border border-border rounded-2xl p-8 text-center">
          <p className="font-body text-sm text-destructive">{error}</p>
        </div>
      ) : data ? (
        <div className="space-y-5">
          <PnlStatCards data={data} />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <PnlRevenueTable
              title="Stripe payments"
              subtitle="Takeout, table, ticket and gift card checkouts since the Stripe switch."
              data={data.stripe}
            />
            <PnlRevenueTable
              title="Base44 Payments"
              subtitle="Takeout, table and gift card payments taken before the Stripe switch."
              data={data.base44Payments}
              note="Platform fees are not included in this figure."
            />
          </div>
          <PnlCateringList catering={data.catering} />
          <PnlYearCard data={data} />
        </div>
      ) : null}
    </div>
  );
}