import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertTriangle, Loader2, Ban } from "lucide-react";

const money = (n) => `$${Number(n || 0).toFixed(2)}`;

export default function KdsCancelOrderDialog({ order, saving, onClose, onConfirm }) {
  const [reason, setReason] = useState("");
  if (!order) return null;

  const subtotal = (order.items || []).reduce(
    (sum, i) => sum + (Number(i.unit_price) || 0) * (Number(i.quantity) || 0),
    0
  );
  const isPaid = order.payment_status === "paid";
  const label = order.order_type === "takeout"
    ? `Takeout — ${order.pickup_name || order.customer_name || "Guest"}`
    : `Table ${order.table_number}`;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-w-md bg-gray-950 border-white/10 text-white">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white">
            <Ban className="w-5 h-5 text-red-400" /> Cancel this order?
          </DialogTitle>
          <DialogDescription className="text-white/60">
            {label} is removed from the kitchen board and marked Cancelled.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-xl bg-white/5 p-3 space-y-1">
            {(order.items || []).map((item, i) => (
              <p key={i} className="font-body text-sm text-white/80">
                {item.quantity}× {item.name}
              </p>
            ))}
            <p className="font-body text-sm font-semibold text-white pt-1">Subtotal {money(subtotal)}</p>
          </div>

          {isPaid ? (
            <div className="flex items-start gap-2 rounded-xl bg-red-500/15 border border-red-500/40 p-3">
              <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
              <p className="font-body text-xs text-red-200 leading-relaxed">
                This order was already paid. Cancelling records a {money(subtotal)} refund as due — issue it in
                Dashboard → Overview → Payments → Manage, then mark it refunded on this screen.
              </p>
            </div>
          ) : (
            <p className="font-body text-xs text-white/50">
              This order has not been paid, so no refund is needed.
            </p>
          )}

          <div>
            <label className="font-body text-xs text-white/50 mb-1 block">Reason (optional)</label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. guest changed their mind, item out of stock"
              className="bg-white/5 border-white/15 text-white placeholder:text-white/30"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={saving}
            className="text-white/70 hover:text-white hover:bg-white/10"
          >
            Keep order
          </Button>
          <Button
            onClick={() => onConfirm(reason.trim())}
            disabled={saving}
            className="bg-red-600 hover:bg-red-500 text-white"
          >
            {saving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Ban className="w-4 h-4 mr-1.5" />}
            {isPaid ? "Cancel & record refund" : "Cancel order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}