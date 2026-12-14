import { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { CalendarRange, RefreshCw } from "lucide-react";
import StaffGate from "@/components/StaffGate";
import useRobotsNoindex from "@/hooks/useRobotsNoindex";
import BanquetEventList from "@/components/banquet/BanquetEventList";
import BanquetEventDetail from "@/components/banquet/BanquetEventDetail";

export default function BanquetEvents() {
  useRobotsNoindex();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const res = await base44.functions.invoke("banquetEvents", { op: "list" });
    if (res.data?.error) throw new Error(res.data.error);
    const list = res.data?.events || [];
    setEvents(list);
    return list;
  }, []);

  useEffect(() => {
    load()
      .then((list) => {
        if (list.length > 0) setSelectedId((current) => current || list[0].beo_id);
      })
      .catch((err) => toast.error(err?.response?.data?.error || err.message || "Could not load banquet events"))
      .finally(() => setLoading(false));
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "Could not refresh");
    }
    setRefreshing(false);
  };

  const selected = events.find((e) => e.beo_id === selectedId) || null;

  return (
    <StaffGate>
      <div className="min-h-screen bg-background">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-8">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <CalendarRange className="w-5 h-5 text-primary" />
              </div>
              <div>
                <h1 className="font-heading text-2xl font-bold">Banquet Events</h1>
                <p className="font-body text-sm text-muted-foreground">
                  Upcoming event orders from the JTAP Ledger — portions, dietary needs and culinary cues.
                </p>
              </div>
            </div>
            <button
              onClick={refresh}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-border bg-card font-body text-sm font-medium hover:border-primary hover:text-primary disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="flex justify-center py-24">
              <div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" />
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-10 text-center">
              <CalendarRange className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="font-heading text-lg font-semibold">No banquet events scheduled</p>
              <p className="font-body text-sm text-muted-foreground mt-1">
                Event orders created in the Ledger for the next 12 months will appear here.
              </p>
            </div>
          ) : (
            <div className="grid lg:grid-cols-[minmax(0,360px)_1fr] gap-6 items-start">
              <BanquetEventList events={events} selectedId={selectedId} onSelect={setSelectedId} />
              <div>
                {selected ? (
                  <BanquetEventDetail event={selected} onSaved={load} />
                ) : (
                  <div className="rounded-2xl border border-dashed border-border p-10 text-center">
                    <p className="font-body text-sm text-muted-foreground">
                      Choose an event to see its food &amp; beverage lines.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </StaffGate>
  );
}