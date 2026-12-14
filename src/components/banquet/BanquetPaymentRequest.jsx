import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { CreditCard, Copy, Check, Mail, MessageSquare, ExternalLink, Loader2 } from "lucide-react";

// Sends the client a Stripe payment link for part or all of the Ledger balance.
// The link itself is created server-side against the BEO's real balance.
export default function BanquetPaymentRequest({ row, balance }) {
  // The client's email comes from the BEO in the Ledger.
  const [email, setEmail] = useState(row.client_email || "");
  const [amount, setAmount] = useState(balance > 0 ? balance.toFixed(2) : "");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [sent, setSent] = useState(false);
  const [smsSent, setSmsSent] = useState(false);
  const [phone, setPhone] = useState(row.client_phone || "");
  const [copied, setCopied] = useState(false);

  const charge = Math.round((Number(amount) || 0) * 100) / 100;
  const amountValid = charge >= 0.5 && charge <= balance + 0.005;
  const emailValid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const phoneValid = phone.replace(/\D/g, "").length >= 10;

  const inputCls =
    "w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";

  const createLink = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke("banquetPaymentLink", {
        op: "create",
        beo_id: row.beo_id,
        beo_number: row.beo_number,
        event_name: row.event_name,
        client_name: row.client_name,
        function_date: row.function_date,
        email: email.trim(),
        amount: charge,
      });
      if (res.data?.url) {
        setLink(res.data.url);
      } else {
        toast.error(res.data?.error || "Could not create the payment link.");
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.error || err.message || "Could not create the payment link."
      );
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
    if (!emailValid) {
      toast.error("Enter the client's email address first.");
      return;
    }
    setBusy(true);
    try {
      const res = await base44.functions.invoke("banquetPaymentLink", {
        op: "email",
        beo_id: row.beo_id,
        to: email.trim(),
        url: link,
        amount: charge,
        total: balance,
        client_name: row.client_name,
        event_name: row.event_name,
        beo_number: row.beo_number,
        function_date: row.function_date,
      });
      if (res.data?.success) {
        setSent(true);
        toast.success("Payment link emailed to " + email.trim());
      } else {
        toast.error(res.data?.error || "The email could not be sent.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "The email could not be sent.");
    }
    setBusy(false);
  };

  const smsLink = async () => {
    if (!phoneValid) {
      toast.error("Enter the client's mobile number first.");
      return;
    }
    setBusy(true);
    try {
      const res = await base44.functions.invoke("banquetPaymentLink", {
        op: "sms",
        beo_id: row.beo_id,
        beo_number: row.beo_number,
        event_name: row.event_name,
        client_name: row.client_name,
        function_date: row.function_date,
        phone: phone.trim(),
        url: link,
        amount: charge,
      });
      if (res.data?.success) {
        setSmsSent(true);
        toast.success("Payment link texted to " + phone.trim());
      } else {
        toast.error(res.data?.error || "The text could not be sent.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "The text could not be sent.");
    }
    setBusy(false);
  };

  return (
    <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <CreditCard className="w-4 h-4 text-primary" />
        <p className="font-body text-sm font-semibold">Request a deposit</p>
      </div>

      {row.payment_link_status === "Sent" && row.payment_link_amount > 0 && (
        <p className="font-body text-xs text-amber-800">
          A ${row.payment_link_amount.toFixed(2)} link was sent
          {row.payment_link_sent_at ? ` on ${new Date(row.payment_link_sent_at).toLocaleDateString()}` : ""} and is
          still waiting to be paid.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="font-body text-xs text-muted-foreground mb-1 block">Amount to collect ($)</label>
          <input
            type="number"
            step="0.01"
            min="0.5"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={Boolean(link)}
            className={inputCls}
            placeholder="0.00"
          />
        </div>
        <div>
          <label className="font-body text-xs text-muted-foreground mb-1 block">Client email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputCls}
            placeholder="client@email.com"
          />
        </div>
      </div>
      <div>
        <label className="font-body text-xs text-muted-foreground mb-1 block">Client mobile (for texting the link)</label>
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className={inputCls}
          placeholder="901-555-0100"
        />
      </div>
      <div className="rounded-lg border border-border bg-card p-2.5 space-y-1">
        <div className="flex justify-between gap-3 font-body text-xs">
          <span className="text-muted-foreground">Total due on the event</span>
          <span className="font-semibold">${balance.toFixed(2)}</span>
        </div>
        <div className="flex justify-between gap-3 font-body text-xs">
          <span className="text-muted-foreground">Client pays today</span>
          <span className="font-semibold">${(charge || 0).toFixed(2)}</span>
        </div>
        <div className="flex justify-between gap-3 font-body text-xs">
          <span className="text-muted-foreground">Remaining after</span>
          <span className="font-semibold">${Math.max(0, balance - charge).toFixed(2)}</span>
        </div>
      </div>
      {!amountValid && (
        <p className="font-body text-xs text-destructive">
          {balance > 0
            ? `Enter between $0.50 and $${balance.toFixed(2)}.`
            : "This event has no balance outstanding."}
        </p>
      )}

      {!link ? (
        <button
          type="button"
          onClick={createLink}
          disabled={busy || !amountValid || balance <= 0}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          {busy ? "Creating payment link…" : `Create $${(charge || 0).toFixed(2)} payment link`}
        </button>
      ) : (
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="font-body text-[11px] font-semibold text-primary uppercase tracking-wide mb-1">
              Payment link
            </p>
            <p className="font-body text-xs break-all leading-relaxed">{link}</p>
            <div className="flex flex-wrap gap-2 mt-2">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-border rounded-full font-body text-xs font-medium hover:bg-muted transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy link"}
              </button>
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-border rounded-full font-body text-xs font-medium hover:bg-muted transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open
              </a>
            </div>
          </div>
          <button
            type="button"
            onClick={emailLink}
            disabled={busy || sent || !emailValid}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            {sent ? "Payment link emailed ✓" : "Email link to client"}
          </button>
          <button
            type="button"
            onClick={smsLink}
            disabled={busy || smsSent || !phoneValid}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-primary text-primary rounded-full font-body text-sm font-semibold hover:bg-primary/5 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
            {smsSent ? "Payment link texted ✓" : "Text link to client"}
          </button>
          <p className="font-body text-xs text-muted-foreground">
            Once the client pays, the payment is recorded here and the balance drops automatically.
          </p>
        </div>
      )}
    </div>
  );
}