import { CalendarDays, Users, DoorOpen } from "lucide-react";
import { banquetStatusMeta, formatBanquetDate } from "@/lib/banquetStatus";
import PrintBeoButton from "./PrintBeoButton";

export default function BanquetEventList({ events, selectedId, onSelect }) {
  return (
    <div className="space-y-3">
      {events.map((ev) => {
        const meta = banquetStatusMeta(ev.status);
        const guests = ev.guests?.guaranteed ?? ev.guests?.expected ?? 0;
        const active = ev.beo_id === selectedId;

        return (
          <div
            key={ev.beo_id}
            className={`w-full rounded-2xl border p-4 transition-colors ${
              active ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/40"
            }`}
          >
            <button type="button" onClick={() => onSelect(ev.beo_id)} className="w-full text-left">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-heading text-base font-semibold leading-tight">{ev.event_name}</p>
                  <p className="font-body text-xs text-muted-foreground mt-0.5">{ev.beo_number}</p>
                </div>
                <span className={`shrink-0 font-body text-[11px] font-semibold px-2 py-0.5 rounded-full ${meta.className}`}>
                  {meta.label}
                </span>
              </div>
            </button>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-body text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5" />
                  {formatBanquetDate(ev.function_date)}
                </span>
                <span className="flex items-center gap-1">
                  <DoorOpen className="w-3.5 h-3.5" />
                  {ev.room?.trim() || "—"}
                </span>
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  {guests} guests
                </span>
              </div>
              <PrintBeoButton event={ev} compact />
            </div>
          </div>
        );
      })}
    </div>
  );
}