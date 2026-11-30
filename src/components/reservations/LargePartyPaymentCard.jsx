import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Users } from "lucide-react";
import { toast } from "sonner";

// Required up-front payment for parties over 25 guests: a $300 non-refundable
// booking fee plus the per-guest refundable deposit. Paying sends the booking
// to the restaurant manager for approval. Amounts are resolved server-side by
// create-reservation-deposit-checkout; the values here are display only.
export default function LargePartyPaymentCard({ reservationId, partySize, perGuest, nonRefundableFee, total }) {
  const [loading, setLoading] = useState(false);
  const fee = Number(nonRefundableFee) || 0;
  const amount = Number(total) || 0;
  const refundable = Math.max(amount - fee, 0);

  const handlePay = async () => {
    setLoading(true);
    try {
      const res = await base44.functions.invoke("create-reservation-deposit-checkout", { reservationId });
      if (res.data?.redirectUrl) {
        window.location.href = res.data.redirectUrl;
        return;
      }
      toast.error(res.data?.error || "Could not start payment. Please try again.");
    } catch {
      toast.error("Could not start payment. Please try again.");
    }
    setLoading(false);
  };

  return (
    <div className="bg-primary/5 border border-primary/20 rounded-2xl p-6 text-left">
      <div className="flex items-start gap-3">
        <Users className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="font-heading text-lg font-semibold text-foreground">Large party — payment required</p>
          <p className="font-body text-sm text-muted-foreground mt-1 leading-relaxed">
            Parties over 25 guests pay a $300 non-refundable booking fee plus a refundable ${perGuest} per-person deposit. Your reservation goes to our manager for approval once payment is received.
          </p>
          <div className="mt-4 space-y-1.5 font-body text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Non-refundable booking fee</span>
              <span className="text-foreground font-medium">${fee.toFixed(2)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Refundable deposit (${perGuest} × {partySize})</span>
              <span className="text-foreground font-medium">${refundable.toFixed(2)}</span>
            </div>
            <div className="flex justify-between gap-4 pt-1.5 border-t border-primary/20">
              <span className="text-foreground font-semibold">Due today</span>
              <span className="text-foreground font-semibold">${amount.toFixed(2)}</span>
            </div>
          </div>
          <button
            onClick={handlePay}
            disabled={loading}
            className="mt-4 px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {loading ? "Starting payment…" : `Pay $${amount.toFixed(2)} & request approval`}
          </button>
        </div>
      </div>
    </div>
  );
}