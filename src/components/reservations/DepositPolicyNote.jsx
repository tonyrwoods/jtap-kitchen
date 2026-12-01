import { Info } from "lucide-react";

// Always-visible deposit / fee disclosure on the reservation page, so the
// refundable and non-refundable amounts are stated before and after booking.
export default function DepositPolicyNote() {
  return (
    <div className="bg-card border border-border rounded-2xl p-5 mb-8">
      <p className="flex items-center gap-2 font-body text-xs uppercase tracking-[0.2em] font-semibold text-muted-foreground mb-3">
        <Info className="w-3.5 h-3.5" /> Deposit &amp; Fee Policy
      </p>
      <ul className="space-y-2 font-body text-sm text-foreground leading-relaxed">
        <li>
          <strong className="font-semibold">Parties of 25 or fewer:</strong> no booking fee. An optional $10 per-guest deposit can be paid to guarantee your table, and that deposit is{" "}
          <strong className="font-semibold">refundable</strong>.
        </li>
        <li>
          <strong className="font-semibold">Parties over 25 guests:</strong> a $300{" "}
          <strong className="font-semibold">non-refundable</strong> booking fee plus a $10 per-guest{" "}
          <strong className="font-semibold">refundable</strong> deposit are due up front, and the booking is confirmed once our manager approves it.
        </li>
      </ul>
    </div>
  );
}