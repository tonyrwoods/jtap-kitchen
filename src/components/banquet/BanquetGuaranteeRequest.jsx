import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Users, Mail, Loader2, CheckCircle2 } from "lucide-react";
import { formatBanquetDate } from "@/lib/banquetStatus";

// Emails the client a private link to confirm their final headcount. The count
// they submit lands on the event so staff see it here.
export default function BanquetGuaranteeRequest({ row }) {
  const [email, setEmail] = useState(row.client_email || "");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const emailValid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const confirmed = Number(row.guaranteed_count) > 0;

  const send = async () => {
    if (!emailValid) {
      toast.error("Enter the client's email address first.");
      return;
    }
    setBusy(true);
    try {
      const res = await base44.functions.invoke("banquetGuaranteeInvite", {
        beo_id: row.beo_id,
        beo_number: row.beo_number,
        event_name: row.event_name,
        client_name: row.client_name,
        client_phone: row.client_phone,
        function_date: row.function_date,
        guest_count: row.guest_count,
        guarantee_deadline: row.guarantee_deadline,
        to: email.trim(),
      });
      if (res.data?.success) {
        setSent(true);
        toast.success("Count confirmation link emailed to " + email.trim());
      } else {
        toast.error(res.data?.error || "The email could not be sent.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "The email could not be sent.");
    }
    setBusy(false);
  };

  return (
    <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-primary" />
        <p className="font-body text-sm font-semibold">Final headcount</p>
      </div>

      {confirmed ? (
        <p className="flex items-center gap-2 font-body text-xs text-green-800">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Client confirmed {row.guaranteed_count} guests
          {row.guarantee_confirmed_at
            ? ` on ${new Date(row.guarantee_confirmed_at).toLocaleDateString()}`
            : ""}
          {" · update the BEO in the Ledger to match."}
        </p>
      ) : (
        <p className="font-body text-xs text-muted-foreground">
          Not confirmed yet
          {row.guarantee_deadline ? ` · due ${formatBanquetDate(row.guarantee_deadline)}` : ""}
          {row.guarantee_link_sent_at
            ? ` · link sent ${new Date(row.guarantee_link_sent_at).toLocaleDateString()}`
            : ""}
        </p>
      )}

      <div>
        <label className="font-body text-xs text-muted-foreground mb-1 block">Client email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
          placeholder="client@email.com"
        />
      </div>

      <button
        type="button"
        onClick={send}
        disabled={busy || !emailValid}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-primary text-primary rounded-full font-body text-sm font-semibold hover:bg-primary/5 disabled:opacity-50"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
        {busy
          ? "Sending…"
          : sent
            ? "Link emailed ✓ · send again"
            : confirmed ? "Resend count link" : "Email count confirmation link"}
      </button>
    </div>
  );
}