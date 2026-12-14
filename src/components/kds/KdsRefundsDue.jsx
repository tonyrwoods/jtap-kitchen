import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RotateCcw, Loader2, CheckCircle } from "lucide-react";

const money = (n) => `$${Number(n || 0).toFixed(2)}`;

export default function KdsRefundsDue({ orders, markingId, onMarkRefunded }) {
  const [open, setOpen] = useState(false);
  const due = orders.filter((o) => o.refund_status === "Refund Due");
  if (due.length === 0) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/20 border border-red-500/50 text-red-300 font-body text-xs font-bold hover:bg-red-500/30 transition-colors"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {due.length} refund{due.length === 1 ? "" : "s"} due
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md bg-gray-950 border-white/10 text-white">
          <DialogHeader>
            <DialogTitle className="text-white">Refunds due</DialogTitle>
            <DialogDescription className="text-white/60">
              Issue each refund in Dashboard → Overview → Payments → Manage (All Payments), then mark it refunded here.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {due.map((o) => (
              <div key={o.id} className="rounded-xl bg-white/5 p-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-body text-sm font-semibold text-white truncate">
                    {o.order_type === "takeout"
                      ? `Takeout — ${o.pickup_name || o.customer_name || "Guest"}`
                      : `Table ${o.table_number}`}
                  </p>
                  <p className="font-body text-xs text-white/50">
                    {money(o.refund_amount)} ·{" "}
                    {new Date(o.cancelled_at || o.updated_date).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                  {o.cancel_reason && (
                    <p className="font-body text-xs text-white/40 italic mt-0.5">{o.cancel_reason}</p>
                  )}
                </div>
                <Button
                  size="sm"
                  onClick={() => onMarkRefunded(o)}
                  disabled={markingId === o.id}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white shrink-0"
                >
                  {markingId === o.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle className="w-3.5 h-3.5" />
                  )}
                  <span className="ml-1.5">Refunded</span>
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}