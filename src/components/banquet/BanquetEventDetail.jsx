import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Clock, Users, DoorOpen, CalendarDays, PlayCircle, CheckCircle2, Loader2, UtensilsCrossed, User, RotateCcw } from "lucide-react";
import { banquetStatusMeta, formatBanquetDate } from "@/lib/banquetStatus";
import BanquetPrepLines from "./BanquetPrepLines";
import BanquetMoneySummary from "./BanquetMoneySummary";
import PrintBeoButton from "./PrintBeoButton";

const dietaryLabel = (d) =>
  typeof d === "string" ? d : d.label || d.diet || d.name || d.type || d.dietary || "Dietary";

const dietaryCount = (d) =>
  typeof d === "string" ? "" : d.count ?? d.guests ?? d.qty ?? "";

function MetaItem({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="w-4 h-4 text-primary mt-0.5 shrink-0" />
      <div>
        <p className="font-body text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="font-body text-sm">{value || "—"}</p>
      </div>
    </div>
  );
}

export default function BanquetEventDetail({ event, onSaved }) {
  const [busy, setBusy] = useState(false);
  const meta = banquetStatusMeta(event.status);
  const guests = event.guests || {};
  const dietary = Array.isArray(event.dietary_counts) ? event.dietary_counts : [];
  const cues = Array.isArray(event.culinary_cues) ? event.culinary_cues : [];
  const finished = event.status === "completed" || event.status === "reconciled";

  const setService = async (status) => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke("banquetEvents", {
        op: "service",
        beo_id: event.beo_id,
        status,
      });
      if (!res.data?.success) throw new Error(res.data?.error || "Could not update status");
      toast.success(
        status === "in_progress" ? (finished ? "Event reopened" : "Service started") : "Event completed"
      );
      await onSaved?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "Could not update status");
    }
    setBusy(false);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-heading text-2xl font-bold">{event.event_name}</h1>
              <span className={`font-body text-[11px] font-semibold px-2 py-0.5 rounded-full ${meta.className}`}>
                {meta.label}
              </span>
            </div>
            <p className="font-body text-sm text-muted-foreground mt-1">
              {event.beo_number}
              {event.revision ? ` · Revision ${event.revision}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <PrintBeoButton event={event} />
            {finished ? (
              <button
                onClick={() => setService("in_progress")}
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-primary text-primary font-body text-sm font-semibold hover:bg-primary/5 disabled:opacity-40 transition-colors"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                Reopen event
              </button>
            ) : (
              <button
                onClick={() => setService("in_progress")}
                disabled={busy || event.status === "in_progress"}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-primary text-primary font-body text-sm font-semibold hover:bg-primary/5 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                Start service
              </button>
            )}
            <button
              onClick={() => setService("completed")}
              disabled={busy || finished}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-primary text-primary-foreground font-body text-sm font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity"
            >
              <CheckCircle2 className="w-4 h-4" />
              Complete event
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 md:grid-cols-3 gap-4">
          <MetaItem icon={CalendarDays} label="Date" value={formatBanquetDate(event.function_date)} />
          <MetaItem icon={Clock} label="Time" value={event.start_time ? `${event.start_time}${event.end_time ? ` – ${event.end_time}` : ""}` : ""} />
          <MetaItem icon={DoorOpen} label="Room" value={event.room?.trim()} />
          <MetaItem icon={User} label="Client" value={event.client_name} />
          <MetaItem icon={User} label="Onsite lead" value={event.onsite_lead} />
          <MetaItem
            icon={Users}
            label="Guests"
            value={`${guests.guaranteed ?? guests.expected ?? "—"} guaranteed · ${guests.expected ?? "—"} expected`}
          />
        </div>
      </section>

      <BanquetMoneySummary event={event} />

      <BanquetPrepLines event={event} onSaved={onSaved} />

      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <UtensilsCrossed className="w-4 h-4 text-primary" />
            <h2 className="font-heading text-base font-semibold">Dietary Counts</h2>
          </div>
          {dietary.length === 0 ? (
            <p className="font-body text-sm text-muted-foreground">No dietary needs recorded.</p>
          ) : (
            <ul className="space-y-2">
              {dietary.map((d, i) => (
                <li key={i} className="flex items-center justify-between font-body text-sm">
                  <span className="capitalize">{dietaryLabel(d)}</span>
                  <span className="font-semibold">{dietaryCount(d)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="w-4 h-4 text-primary" />
            <h2 className="font-heading text-base font-semibold">Culinary Cues</h2>
          </div>
          {cues.length === 0 ? (
            <p className="font-body text-sm text-muted-foreground">No culinary cues for this event.</p>
          ) : (
            <ul className="space-y-3">
              {cues.map((c, i) => (
                <li key={i} className="flex gap-3">
                  <span className="font-body text-sm font-semibold text-primary shrink-0 w-14">{c.time}</span>
                  <div>
                    <p className="font-body text-sm">{c.activity}</p>
                    {c.owner && <p className="font-body text-xs text-muted-foreground">{c.owner}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}