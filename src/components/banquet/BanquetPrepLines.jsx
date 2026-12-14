import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import { Save, Loader2, ChefHat } from "lucide-react";

// Planned vs prepared portions. Prepared quantities are written straight back to
// the JTAP Ledger through the banquetEvents function, never stored locally.
export default function BanquetPrepLines({ event, onSaved }) {
  const [qty, setQty] = useState({});
  const [notes, setNotes] = useState({});
  const [saving, setSaving] = useState(false);

  const lines = event.lines || [];

  useEffect(() => {
    const q = {};
    const n = {};
    lines.forEach((l) => {
      q[l.index] = l.prepared_qty === null || l.prepared_qty === undefined ? "" : String(l.prepared_qty);
      n[l.index] = l.notes || "";
    });
    setQty(q);
    setNotes(n);
  }, [event.beo_id, event.lines]);

  const preparedTotal = lines.reduce((sum, l) => sum + (Number(qty[l.index]) || 0), 0);
  const plannedTotal = lines.reduce((sum, l) => sum + (Number(l.planned_qty) || 0), 0);
  const linesTotal = lines.reduce((sum, l) => sum + (Number(l.line_total) || 0), 0);
  const money = (v) =>
    v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? "—" : `$${Number(v).toFixed(2)}`;

  const save = async () => {
    setSaving(true);
    try {
      const res = await base44.functions.invoke("banquetEvents", {
        op: "prep",
        beo_id: event.beo_id,
        lines: lines.map((l) => ({
          index: l.index,
          prepared_qty: qty[l.index] === "" ? null : Number(qty[l.index]),
          notes: notes[l.index] || "",
        })),
      });
      if (!res.data?.success) throw new Error(res.data?.error || "Could not save prep");
      toast.success("Prepared quantities saved to the Ledger");
      await onSaved?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || "Could not save prep");
    }
    setSaving(false);
  };

  return (
    <section className="rounded-2xl border border-border bg-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <ChefHat className="w-4 h-4 text-primary" />
          <h2 className="font-heading text-base font-semibold">Food &amp; Beverage Lines</h2>
        </div>
        <p className="font-body text-xs text-muted-foreground">
          {preparedTotal} prepared of {plannedTotal} planned
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="bg-muted/50">
            <tr className="font-body text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-2 font-semibold">Course / Item</th>
              <th className="px-4 py-2 font-semibold w-20">Planned</th>
              <th className="px-4 py-2 font-semibold w-24">Unit</th>
              <th className="px-4 py-2 font-semibold w-28 text-right">Line total</th>
              <th className="px-4 py-2 font-semibold w-28">Prepared</th>
              <th className="px-4 py-2 font-semibold min-w-[220px]">Notes</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.index} className="border-t border-border align-top">
                <td className="px-4 py-3">
                  <p className="font-body text-sm font-medium">{l.item}</p>
                  <p className="font-body text-xs text-muted-foreground">
                    {l.course}
                    {l.service_style ? ` · ${l.service_style}` : ""}
                  </p>
                  {l.dietary_notes && (
                    <p className="font-body text-xs text-primary mt-1">{l.dietary_notes}</p>
                  )}
                </td>
                <td className="px-4 py-3 font-body text-sm">{l.planned_qty ?? "—"}</td>
                <td className="px-4 py-3 font-body text-sm whitespace-nowrap">{money(l.unit_price)}</td>
                <td className="px-4 py-3 font-body text-sm font-semibold text-right whitespace-nowrap">
                  {money(l.line_total)}
                </td>
                <td className="px-4 py-3">
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    aria-label={`Prepared quantity for ${l.item}`}
                    value={qty[l.index] ?? ""}
                    onChange={(e) => setQty((prev) => ({ ...prev, [l.index]: e.target.value }))}
                    placeholder="—"
                    className="w-20 rounded-lg border border-input bg-background px-2 py-1.5 font-body text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    aria-label={`Prep notes for ${l.item}`}
                    value={notes[l.index] ?? ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [l.index]: e.target.value }))}
                    placeholder="Kitchen notes"
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-body text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-border">
        <p className="font-body text-sm">
          <span className="text-muted-foreground">Order F&amp;B total</span>{" "}
          <span className="font-heading text-base font-bold">${linesTotal.toFixed(2)}</span>
        </p>
        <button
          onClick={save}
          disabled={saving || lines.length === 0}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary text-primary-foreground font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? "Saving…" : "Save prep to Ledger"}
        </button>
      </div>
    </section>
  );
}