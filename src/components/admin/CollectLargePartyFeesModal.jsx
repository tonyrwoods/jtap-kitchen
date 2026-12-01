import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Copy, Mail, Loader2, Check, Users, ExternalLink } from "lucide-react";
import { toast } from "sonner";

// Collects the up-front large-party payment on a reservation that was booked
// (or upgraded) without going through the online large-party flow.
// The $300 non-refundable fee is stamped on the reservation so the server-side
// checkout charges fee + per-guest deposit; the guest pays via a Stripe link.
const LARGE_PARTY_FEE = 300; // matches submitReservation + create-reservation-deposit-checkout

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default function CollectLargePartyFeesModal({ reservation, onClose, onUpdated }) {
  const [perGuest, setPerGuest] = useState(10);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    base44.entities.AppSettings.list()
      .then((rows) => {
        const s = rows?.[0];
        if (s && s.reservation_deposit_amount != null) setPerGuest(Number(s.reservation_deposit_amount));
      })
      .catch(() => {});
  }, []);

  const partySize = Number(reservation.party_size) || 0;
  const refundable = perGuest * partySize;
  const total = LARGE_PARTY_FEE + refundable;
  const firstName = (reservation.guest_name || "").split(" ")[0] || "there";

  const createLink = async () => {
    setBusy(true);
    try {
      if (Number(reservation.large_party_fee) !== LARGE_PARTY_FEE) {
        await base44.entities.Reservation.update(reservation.id, { large_party_fee: LARGE_PARTY_FEE });
        onUpdated?.();
      }
      const res = await base44.functions.invoke("create-reservation-deposit-checkout", { reservationId: reservation.id });
      if (res.data?.redirectUrl) {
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
<p>To hold your party of ${partySize} on <strong>${esc(reservation.date)} at ${esc(reservation.time)}</strong>, we collect the large-party payment up front:</p>
<ul>
  <li>$300.00 non-refundable booking fee</li>
  <li>$${refundable.toFixed(2)} refundable deposit ($${perGuest} × ${partySize} guests)</li>
  <li><strong>Total due today: $${total.toFixed(2)}</strong></li>
</ul>
<p><a href="${link}" style="display:inline-block;background:#C89B4F;color:#000;padding:12px 24px;border-radius:24px;text-decoration:none;font-weight:600;">Pay $${total.toFixed(2)} securely</a></p>
<p>Once payment is received your reservation is locked in. Questions? Call us at 901-213-8085.</p>`,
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
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Non-refundable booking fee</span>
            <span className="font-medium">${LARGE_PARTY_FEE.toFixed(2)}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Refundable deposit (${perGuest} × {partySize})</span>
            <span className="font-medium">${refundable.toFixed(2)}</span>
          </div>
          <div className="flex justify-between gap-4 pt-1.5 border-t border-border">
            <span className="font-semibold">Total due today</span>
            <span className="font-semibold">${total.toFixed(2)}</span>
          </div>
        </div>

        {!link ? (
          <button
            onClick={createLink}
            disabled={busy}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {busy ? "Creating payment link…" : `Create $${total.toFixed(2)} payment link`}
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
              Once the guest pays, the booking is marked deposit paid and returns to Pending Approval for a final check.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}