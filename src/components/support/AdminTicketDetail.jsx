import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, Send } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import TicketStatusBadge from "./TicketStatusBadge";
import SupportTicketThread from "./SupportTicketThread";
import { STATUS_OPTIONS, categoryLabel, formatWhen, priorityMeta, TONE_CLASSES } from "./supportConstants";

const inputClass =
  "w-full rounded-xl border border-border bg-background px-4 py-2.5 font-body text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

// Admin ticket detail: full thread, reply box, status selector, resolution note.
export default function AdminTicketDetail({ ticket, open, onClose, onUpdated }) {
  const [status, setStatus] = useState(ticket?.status || "open");
  const [reply, setReply] = useState("");
  const [resolutionNote, setResolutionNote] = useState(ticket?.resolution_note || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ticket) return;
    setStatus(ticket.status || "open");
    setResolutionNote(ticket.resolution_note || "");
    setReply("");
    setError("");
  }, [ticket?.id]);

  const save = async () => {
    if (!ticket) return;
    setError("");
    const payload = { action: "staff_update", ticket_id: ticket.id, status };
    if (reply.trim()) payload.message = reply.trim();
    if (resolutionNote !== (ticket.resolution_note || "")) payload.resolution_note = resolutionNote;

    setBusy(true);
    try {
      const res = await base44.functions.invoke("supportPortalApi", payload);
      if (res.data?.success) {
        const updated = res.data.ticket;
        setReply("");
        setStatus(updated.status || status);
        setResolutionNote(updated.resolution_note || "");
        window.base44NativeBridge?.haptics?.notification("success");
        onUpdated?.(updated);
      } else {
        setError(res.data?.error || "Could not update the ticket.");
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Could not update the ticket.");
    }
    setBusy(false);
  };

  if (!ticket) return null;
  const priority = priorityMeta(ticket.priority);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose?.(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">
            {ticket.ticket_number} · {ticket.subject}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="font-body text-sm text-muted-foreground space-y-1">
              <p>
                {ticket.submitter_name} · {ticket.submitter_email}
                {ticket.company_name ? ` · ${ticket.company_name}` : ""}
              </p>
              <p>Opened {formatWhen(ticket.created_date)}</p>
            </div>
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <TicketStatusBadge status={ticket.status} />
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold font-body ${
              TONE_CLASSES[priority.tone] || TONE_CLASSES.gray
            }`}
          >
            {priority.label} priority
          </span>
          <span className="font-body text-xs text-muted-foreground">
            {categoryLabel(ticket.category)}
          </span>
        </div>

        <div className="rounded-xl border border-border bg-background p-4">
          <SupportTicketThread messages={ticket.messages} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="admin-reply" className="font-body text-sm font-medium text-foreground">
            Reply to customer
          </label>
          <textarea
            id="admin-reply"
            rows={4}
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            className={inputClass}
            placeholder="Type a reply. The customer is emailed when you add one."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="admin-status" className="font-body text-sm font-medium text-foreground">
              Status
            </label>
            <select
              id="admin-status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={inputClass}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="admin-resolution" className="font-body text-sm font-medium text-foreground">
              Resolution Note
            </label>
            <input
              id="admin-resolution"
              value={resolutionNote}
              onChange={(event) => setResolutionNote(event.target.value)}
              className={inputClass}
              placeholder="Shown to the customer"
            />
          </div>
        </div>

        {error && <p className="font-body text-sm text-destructive">{error}</p>}

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 border border-border rounded-full font-body text-sm hover:bg-muted transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Save Update
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}