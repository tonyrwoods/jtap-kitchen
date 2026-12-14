import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { CalendarDays, Users, CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import { formatBanquetDate } from "@/lib/banquetStatus";

// Public page behind the client's headcount link. The count they confirm here is
// what the kitchen prepares and bills for, so it is saved on the event.
export default function BanquetGuarantee() {
  const { token } = useParams();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState("");
  const [count, setCount] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    base44.functions
      .invoke("banquetGuarantee", { op: "get", token })
      .then((res) => {
        if (res.data?.event) {
          setEvent(res.data.event);
          const current = res.data.event.guaranteed_count || res.data.event.guest_count;
          setCount(current ? String(current) : "");
        } else {
          setError(res.data?.error || "This link is not valid.");
        }
      })
      .catch((err) => setError(err?.response?.data?.error || err.message || "This link is not valid."));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    const value = Math.round(Number(count));
    if (!(value >= 1)) {
      setFormError("Enter the number of guests attending.");
      return;
    }
    setFormError("");
    setBusy(true);
    try {
      const res = await base44.functions.invoke("banquetGuarantee", { op: "submit", token, count: value });
      if (res.data?.success) {
        setEvent(res.data.event);
        window.base44NativeBridge?.haptics?.notification("success");
      } else {
        setFormError(res.data?.error || "Your count could not be saved.");
      }
    } catch (err) {
      setFormError(err?.response?.data?.error || err.message || "Your count could not be saved.");
    }
    setBusy(false);
  };

  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="bg-card border border-border rounded-2xl p-8 max-w-md text-center">
          <AlertCircle className="w-8 h-8 text-destructive mx-auto mb-3" />
          <h1 className="font-heading text-xl font-semibold mb-2">This link is not valid</h1>
          <p className="font-body text-sm text-muted-foreground">
            Please call us at 901-213-8085 and we will confirm your count for you.
          </p>
        </div>
      </div>
    );
  }

  if (!event) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  const confirmed = Boolean(event.guarantee_confirmed_at);

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-6">
          <p className="font-heading text-2xl font-semibold">JTAP Kitchen</p>
          <p className="font-body text-xs uppercase tracking-widest text-muted-foreground mt-1">
            Banquet final count
          </p>
        </div>

        <div className="bg-card border border-border rounded-2xl p-6">
          <h1 className="font-heading text-xl font-semibold">
            {event.event_name || "Your banquet"}
          </h1>
          <div className="flex flex-wrap gap-x-4 gap-y-1 font-body text-sm text-muted-foreground mt-2">
            <span className="flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4" />
              {formatBanquetDate(event.function_date)}
            </span>
            {event.beo_number && <span>{event.beo_number}</span>}
          </div>

          {confirmed ? (
            <div className="mt-6 rounded-xl bg-green-50 border border-green-200 p-4">
              <p className="flex items-center gap-2 font-body text-sm font-semibold text-green-800">
                <CheckCircle2 className="w-4 h-4" />
                Count confirmed: {event.guaranteed_count} guests
              </p>
              <p className="font-body text-xs text-green-800/80 mt-1">
                Confirmed {new Date(event.guarantee_confirmed_at).toLocaleDateString()}. Need to change it? Call us
                at 901-213-8085.
              </p>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <p className="font-body text-sm">
                Please confirm the final number of guests attending
                {event.guarantee_deadline ? ` by ${formatBanquetDate(event.guarantee_deadline)}` : ""}. This is the
                number we prepare and bill for.
              </p>
              <div>
                <label className="font-body text-xs text-muted-foreground mb-1 block">
                  Final guest count
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min="1"
                    inputMode="numeric"
                    value={count}
                    onChange={(e) => setCount(e.target.value)}
                    className="w-full border border-input rounded-lg pl-9 pr-3 py-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="Number of guests"
                  />
                </div>
              </div>
              {formError && <p className="font-body text-xs text-destructive">{formError}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {busy ? "Saving…" : "Confirm my final count"}
              </button>
            </form>
          )}
        </div>

        <p className="font-body text-xs text-center text-muted-foreground mt-6">
          Questions? Call JTAP Kitchen at 901-213-8085.
        </p>
      </div>
    </div>
  );
}