import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Copy, Mail, Loader2, Check, Users, ExternalLink } from "lucide-react";
import { toast } from "sonner";

// The server quotes the recorded balance when present, or the standard
// large-party payment for a booking with no amount recorded yet.

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default function CollectLargePartyFeesModal({ reservation, onClose, onUpdated }) {
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setQuote(null);
    setQuoteError("");
    base44.functions.invoke("create-reservation-deposit-checkout", {
      reservationId: reservation.id, collectFees: true, previewOnly: true,
    }).then(({ data }) => {
      if (active) {
        if (data?.quote) {
          setQuote(data.quote);
          setAmount(String(data.quote.total));
        } else setQuoteError(data?.error || "Could not load the payment amount.");
      }
    }).catch((err) => {
      if (active) setQuoteError(err?.response?.data?.error || "Could not load the payment amount.");
    });
    return () => { active = false; };
  }, [reservation.id]);

  const partySize = Number(reservation.party_size) || 0;
  const total = quote?.total || 0;
  // A recorded balance can be collected in part: whatever is taken today comes off it.
  const canPartPay = Boolean(quote?.usesRecordedAmount);
  const collectAmount = Math.round((Number(amount) || 0) * 100) / 100;
  const remaining = Math.max(0, Math.round((total - collectAmount) * 100) / 100);
  const amountValid = !canPartPay || (collectAmount >= 0.5 && collectAmount <= total + 0.005);
  const firstName = (reservation.guest_name || "").split(" ")[0] || "there";

  const createLink = async () => {
    if (!quote) return;
    setBusy(true);
    try {
      const res = await base44.functions.invoke("create-reservation-deposit-checkout", {
        reservationId: reservation.id, collectFees: true, expectedAmount: quote.total,
        amount: canPartPay ? collectAmount : quote.total,
      });
      if (res.data?.redirectUrl) {
        setQuote(res.data.quote);
        setLink(res.data.redirectUrl);
        onUpdated?.();
      } else {
        toast.error(res.data?.error || "Could not create the payment link.");
      }
    } catch (err) {
      const reason = err?.response?.data?.error || err?.message || "unknown error";
      toast.error("Could not create the payment link: " + reason);
    }
    setBusy(false);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy — select the link and copy it manually.");
    }
  };

  const emailLink = async () => {
    setBusy(true);
    try {
      await base44.functions.invoke("sendReservationMessage", {
        reservation_id: reservation.id,
        subject: `Payment for your party of ${partySize} — JTAP Kitchen`,
        message: `<p>Hi ${esc(firstName)},</p>
<p>The amount due for your party of ${partySize} on <strong>${esc(reservation.date)} at ${esc(reservation.time)}</strong> is:</p>
<ul>
  ${quote.usesRecordedAmount
    ? `<li>Reservation balance: $${total.toFixed(2)}</li>${quote.depositNotes ? `<li>${esc(quote.depositNotes)}</li>` : ""}`
    : `<li>$${quote.bookingFee.toFixed(2)} non-refundable booking fee</li><li>$${quote.refundable.toFixed(2)} refundable deposit ($${quote.perGuest} × ${partySize} guests)</li>`}
  <li><strong>Due today: $${collectAmount.toFixed(2)}</strong></li>
  ${remaining > 0 ? `<li>Remaining balance after this payment: $${remaining.toFixed(2)}</li>` : ""}
</ul>
<p><a href="${link}" style="display:inline-block;background:#C89B4F;color:#000;padding:12px 24px;border-radius:24px;text-decoration:none;font-weight:600;">Pay $${collectAmount.toFixed(2)} securely</a></p>
<p>${quote.requiresApproval ? "Once payment is received, your reservation will be sent for final approval." : "Once payment is received, your reservation balance will be marked paid."} Questions? Call us at 901-213-8085.</p>`,
      });
      setSent(true);
      toast.success("Payment link emailed to the guest");
    } catch (err) {
      toast.error("Email failed: " + (err?.message || "unknown error"));
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6 overflow-y-auto" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-md my-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="font-heading text-lg font-semibold flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" /> Collect large-party payment
            </h3>
            <p className="font-body text-xs text-muted-foreground mt-1">
              {reservation.guest_name} · party of {partySize} · {reservation.date} at {reservation.time}
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded-lg transition-colors" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-1.5 font-body text-sm">
          {quoteError ? <p role="alert" className="text-destructive">{quoteError}</p> : !quote ? (
            <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading payment amount…</p>
          ) : (
            <>
              {quote.usesRecordedAmount ? (
                <div className="flex justify-between gap-4"><span className="text-muted-foreground">Outstanding balance</span><span className="font-medium">${total.toFixed(2)}</span></div>
              ) : (
                <>
                  <div className="flex justify-between gap-4"><span className="text-muted-foreground">Non-refundable booking fee</span><span className="font-medium">${quote.bookingFee.toFixed(2)}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted-foreground">Refundable deposit (${quote.perGuest} × {partySize})</span><span className="font-medium">${quote.refundable.toFixed(2)}</span></div>
                </>
              )}
              {quote.depositNotes && <p className="text-xs text-muted-foreground">{quote.depositNotes}</p>}
              <div className="flex justify-between gap-4 pt-1.5 border-t border-border">
                <span className="font-semibold">Balance due</span><span className="font-semibold">${total.toFixed(2)}</span>
              </div>
            </>
          )}
        </div>

        {quote && canPartPay && !link && (
          <div className="mt-3">
            <label className="font-body text-xs text-muted-foreground mb-1 block">Amount to collect today ($)</label>
            <input
              type="number" step="0.01" min="0.5" max={total} inputMode="decimal"
              value={amount} onChange={(e) => setAmount(e.target.value)}
              className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <p className={`font-body text-xs mt-1 ${amountValid ? "text-muted-foreground" : "text-destructive"}`}>
              {amountValid ? `Balance after this payment: $${remaining.toFixed(2)}` : `Enter between $0.50 and $${total.toFixed(2)}.`}
            </p>
          </div>
        )}

        {!link ? (
          <button
            onClick={createLink}
            disabled={busy || !quote || !amountValid}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {busy ? "Creating payment link…" : quote ? `Create $${collectAmount.toFixed(2)} payment link` : quoteError ? "Payment amount unavailable" : "Loading payment amount…"}
          </button>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
              <p className="font-body text-xs font-semibold text-primary uppercase tracking-wide mb-1.5">Payment link</p>
              <p className="font-body text-xs text-foreground break-all leading-relaxed">{link}</p>
              <div className="flex flex-wrap gap-2 mt-3">
                <button onClick={copyLink} className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-border rounded-full font-body text-xs font-medium hover:bg-muted transition-colors">
                  {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied" : "Copy link"}
                </button>
                <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-border rounded-full font-body text-xs font-medium hover:bg-muted transition-colors">
                  <ExternalLink className="w-3.5 h-3.5" /> Open
                </a>
              </div>
            </div>
            <button
              onClick={emailLink}
              disabled={busy || sent}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
              {sent ? "Payment link emailed ✓" : `Email link to ${reservation.email}`}
            </button>
            {sent && (
              <button
                onClick={onClose}
                className="w-full inline-flex items-center justify-center px-5 py-2.5 border border-border rounded-full font-body text-sm font-semibold hover:bg-muted transition-colors"
              >
                Close
              </button>
            )}
            <p className="font-body text-xs text-muted-foreground">
              {quote?.requiresApproval
                ? "Once the guest pays, the booking returns to Pending Approval for a final check."
                : remaining > 0
                  ? `Once the guest pays, $${collectAmount.toFixed(2)} is recorded and $${remaining.toFixed(2)} stays on the balance.`
                  : "Once the guest pays, the recorded reservation balance is marked paid."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}