import { useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Plus, Trash2, Loader2, Sparkles } from "lucide-react";
import { formatBanquetDate } from "@/lib/banquetStatus";
import { round2 } from "@/hooks/useBanquetPayments";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });

const addDays = (iso, days) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const STATUS = {
  Paid: "bg-green-100 text-green-800",
  Partial: "bg-amber-100 text-amber-800",
  Overdue: "bg-red-100 text-red-800",
  Due: "bg-muted text-muted-foreground",
};

// Money received is applied against the schedule in order, so each milestone's
// state is derived from the event's paid total — never stored separately.
export function scheduleProgress(row) {
  const milestones = Array.isArray(row.milestones) ? row.milestones : [];
  let left = round2(row.amount_paid);
  return milestones.map((m) => {
    const amount = round2(m.amount);
    const covered = Math.max(0, Math.min(left, amount));
    left = round2(left - covered);
    const paid = amount > 0 && covered >= amount - 0.005;
    const partial = !paid && covered > 0;
    const overdue = !paid && Boolean(m.due_date) && m.due_date < today();
    return {
      ...m,
      amount,
      covered,
      status: paid ? "Paid" : partial ? "Partial" : overdue ? "Overdue" : "Due",
    };
  });
}

export function nextMilestone(row) {
  return scheduleProgress(row).find((m) => m.status !== "Paid") || null;
}

// The payment plan for one banquet: what is due, when, and how much of it has
// been collected so far.
export default function BanquetPaymentSchedule({ row, savePayment }) {
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(Array.isArray(row.milestones) ? row.milestones : []);

  const progress = scheduleProgress({ ...row, milestones: list });
  const scheduled = round2(progress.reduce((sum, m) => sum + m.amount, 0));
  const value = round2(amount);

  const inputCls =
    "w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";

  const persist = async (milestones) => {
    setBusy(true);
    try {
      await savePayment(row, { milestones });
      setList(milestones);
      window.base44NativeBridge?.haptics?.notification("success");
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "Could not save the schedule");
    }
    setBusy(false);
  };

  const add = async (e) => {
    e.preventDefault();
    if (!(value > 0)) {
      toast.error("Enter the amount for this payment.");
      return;
    }
    await persist([...list, { label: label.trim() || "Payment", amount: value, due_date: dueDate }]);
    setLabel("");
    setAmount("");
    setDueDate("");
  };

  const suggest = () => {
    const total = round2(row.total_amount);
    if (!(total > 0)) {
      toast.error("Set the contract total first.");
      return;
    }
    const half = round2(total / 2);
    persist([
      { label: "Down payment", amount: half, due_date: today() },
      { label: "Balance", amount: round2(total - half), due_date: addDays(row.function_date, -14) },
    ]);
  };

  return (
    <div className="mt-4 rounded-xl border border-border bg-muted/30 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-primary" />
          <p className="font-body text-sm font-semibold">Payment schedule</p>
        </div>
        {list.length > 0 && (
          <span className="font-body text-xs text-muted-foreground">
            {round2(row.amount_paid).toFixed(2)} of {scheduled.toFixed(2)} collected
          </span>
        )}
      </div>

      {list.length === 0 ? (
        <p className="font-body text-xs text-muted-foreground">
          No schedule yet — add the payments you expect and when they are due.
        </p>
      ) : (
        <div className="space-y-1.5">
          {progress.map((m, i) => (
            <div key={`${m.label}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-card border border-border px-3 py-2">
              <div className="min-w-0">
                <p className="font-body text-sm font-medium truncate">{m.label}</p>
                <p className="font-body text-xs text-muted-foreground">
                  ${m.amount.toFixed(2)}
                  {m.due_date ? ` · due ${formatBanquetDate(m.due_date)}` : ""}
                  {m.covered > 0 && m.status !== "Paid" ? ` · $${m.covered.toFixed(2)} received` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS[m.status]}`}>
                  {m.status}
                </span>
                <button
                  type="button"
                  onClick={() => persist(list.filter((_, idx) => idx !== i))}
                  disabled={busy}
                  className="p-1 text-muted-foreground hover:text-destructive transition-colors"
                  aria-label={`Remove ${m.label}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={add} className="grid grid-cols-2 gap-2">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className={`${inputCls} col-span-2`}
          placeholder="Milestone (e.g. Down payment)"
        />
        <input
          type="number"
          step="0.01"
          min="0.5"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={inputCls}
          placeholder="Amount ($)"
        />
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className={inputCls}
          aria-label="Due date"
        />
        <button
          type="submit"
          disabled={busy || !(value > 0)}
          className="col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2 border border-primary text-primary rounded-full font-body text-sm font-semibold hover:bg-primary/5 disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          {busy ? "Saving…" : "Add milestone"}
        </button>
      </form>

      {list.length === 0 && (
        <button
          type="button"
          onClick={suggest}
          disabled={busy || !(round2(row.total_amount) > 0)}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full font-body text-xs font-medium border border-border hover:bg-muted transition-colors disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Suggest: half now, balance 14 days before
        </button>
      )}
    </div>
  );
}