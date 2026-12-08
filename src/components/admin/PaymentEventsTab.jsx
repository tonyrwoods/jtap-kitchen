import { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, CheckCircle2, Clock, MinusCircle, RefreshCw } from "lucide-react";

const STATUS_STYLES = {
  Processed: "bg-green-100 text-green-800",
  Ignored: "bg-muted text-muted-foreground",
  "Needs Attention": "bg-red-100 text-red-800",
};

const FILTERS = ["All", "Needs Attention", "Processed", "Ignored"];

function StatusIcon({ status }) {
  if (status === "Processed") return <CheckCircle2 className="w-4 h-4 text-green-600" />;
  if (status === "Needs Attention") return <AlertTriangle className="w-4 h-4 text-red-600" />;
  return <MinusCircle className="w-4 h-4 text-muted-foreground" />;
}

function formatWhen(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

export default function PaymentEventsTab() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("All");

  const load = useCallback(async () => {
    setLoading(true);
    const rows = await base44.entities.PaymentEventLog.list("-received_at", 100);
    setEvents(rows);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const attention = events.filter(e => e.status === "Needs Attention");
  const processed = events.filter(e => e.status === "Processed");
  const visible = filter === "All" ? events : events.filter(e => e.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-heading text-lg font-semibold">Payment Events</h3>
          <p className="font-body text-sm text-muted-foreground max-w-2xl">
            Every payment notification the app receives is recorded here. Anything under{" "}
            <span className="font-semibold text-red-700">Needs Attention</span> means money may have
            been taken without the booking being updated.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 border border-border rounded-full font-body text-sm hover:bg-muted transition-colors disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: "Needs Attention", value: attention.length, color: "bg-red-500" },
          { label: "Processed", value: processed.length, color: "bg-green-500" },
          { label: "Total Logged", value: events.length, color: "bg-primary" },
        ].map(s => (
          <div key={s.label} className="bg-card border border-border rounded-2xl p-5 flex items-center gap-4">
            <div className={`p-3 rounded-xl ${s.color}`}>
              <Clock className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="font-body text-sm text-muted-foreground">{s.label}</p>
              <p className="font-heading text-2xl font-bold">{s.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 rounded-full font-body text-sm font-medium transition-all ${
              filter === f ? "bg-primary text-primary-foreground" : "border border-border hover:bg-muted"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <div className="text-center py-16 bg-card border border-border rounded-2xl">
          <Clock className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-body text-muted-foreground">
            {events.length === 0
              ? "No payment notifications have come in yet."
              : `No events with the "${filter}" outcome.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map(ev => (
            <div key={ev.id} className="bg-card border border-border rounded-2xl p-5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusIcon status={ev.status} />
                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_STYLES[ev.status] || "bg-muted text-muted-foreground"}`}>
                  {ev.status}
                </span>
                <span className="font-body text-sm font-medium">{ev.event_type}</span>
                {ev.reference_type && ev.reference_type !== "Unknown" && (
                  <span className="font-body text-xs text-muted-foreground">
                    {ev.reference_type}{ev.reference_id ? ` · ${ev.reference_id.slice(0, 10)}…` : ""}
                  </span>
                )}
                {Number(ev.amount) > 0 && (
                  <span className="font-heading text-sm font-semibold text-primary">${Number(ev.amount).toFixed(2)}</span>
                )}
                <span className="font-body text-xs text-muted-foreground ml-auto">{formatWhen(ev.received_at || ev.created_date)}</span>
              </div>
              {ev.summary && <p className="font-body text-sm text-muted-foreground">{ev.summary}</p>}
              {ev.error_message && (
                <p className="font-body text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 break-words">
                  {ev.error_message}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}