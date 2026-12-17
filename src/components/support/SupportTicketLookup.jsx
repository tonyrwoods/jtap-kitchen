import { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, Search, Send, ArrowLeft } from "lucide-react";
import TicketStatusBadge from "./TicketStatusBadge";
import SupportTicketThread from "./SupportTicketThread";
import { categoryLabel, formatWhen, saveLastTicket } from "./supportConstants";

const inputClass =
  "w-full rounded-xl border border-border bg-background px-4 py-2.5 font-body text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

// Public ticket lookup: ticket number + access code shows the status, the full
// conversation thread, and a reply box.
export default function SupportTicketLookup({ initialTicket }) {
  const [ticketNumber, setTicketNumber] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [ticket, setTicket] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState("");

  const lookup = useCallback(async (number, code) => {
    const tn = String(number || "").trim().toUpperCase();
    const ac = String(code || "").trim();
    if (!tn || !ac) {
      setError("Enter both your ticket number and access code.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await base44.functions.invoke("supportPortalApi", {
        action: "lookup",
        ticket_number: tn,
        access_code: ac,
      });
      if (res.data?.success) {
        setTicket(res.data.ticket);
        setTicketNumber(res.data.ticket.ticket_number);
        setAccessCode(ac);
        saveLastTicket({ ticket_number: res.data.ticket.ticket_number, access_code: ac });
      } else {
        setError(res.data?.error || "We could not find that ticket.");
      }
    } catch (err) {
      setError(err?.response?.data?.error || "We could not find that ticket.");
    }
    setBusy(false);
  }, []);

  const seedNumber = initialTicket?.ticket_number;
  const seedCode = initialTicket?.access_code;

  useEffect(() => {
    if (seedNumber && seedCode) {
      setTicketNumber(seedNumber);
      setAccessCode(seedCode);
      lookup(seedNumber, seedCode);
    }
  }, [seedNumber, seedCode, lookup]);

  const submitLookup = (event) => {
    event.preventDefault();
    lookup(ticketNumber, accessCode);
  };

  const sendReply = async (event) => {
    event.preventDefault();
    setReplyError("");
    if (!replyText.trim()) {
      setReplyError("Please enter a message.");
      return;
    }
    setReplying(true);
    try {
      const res = await base44.functions.invoke("supportPortalApi", {
        action: "reply",
        ticket_number: ticket.ticket_number,
        access_code: accessCode.trim(),
        message: replyText.trim(),
      });
      if (res.data?.success) {
        setTicket(res.data.ticket);
        setReplyText("");
        window.base44NativeBridge?.haptics?.notification("success");
      } else {
        setReplyError(res.data?.error || "Your reply could not be sent.");
      }
    } catch (err) {
      setReplyError(err?.response?.data?.error || "Your reply could not be sent.");
    }
    setReplying(false);
  };

  if (ticket) {
    return (
      <div className="space-y-5">
        <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="font-body text-xs uppercase tracking-wide text-muted-foreground">
                {ticket.ticket_number}
              </p>
              <h2 className="font-heading text-2xl font-bold text-foreground">{ticket.subject}</h2>
            </div>
            <TicketStatusBadge status={ticket.status} />
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 font-body text-xs text-muted-foreground">
            <span>Category: {categoryLabel(ticket.category)}</span>
            <span>Opened: {formatWhen(ticket.created_date)}</span>
            <span>Last activity: {formatWhen(ticket.last_activity_at)}</span>
          </div>
          {ticket.resolution_note ? (
            <div className="rounded-xl border border-border bg-background p-4">
              <p className="font-body text-xs uppercase tracking-wide text-muted-foreground mb-1">
                Resolution Note
              </p>
              <p className="font-body text-sm text-foreground whitespace-pre-wrap">{ticket.resolution_note}</p>
            </div>
          ) : null}
        </div>

        <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
          <h3 className="font-heading text-lg font-bold text-foreground">Conversation</h3>
          <SupportTicketThread messages={ticket.messages} />
        </div>

        <form onSubmit={sendReply} className="bg-card border border-border rounded-2xl p-6 space-y-3">
          <label htmlFor="support-reply" className="font-body text-sm font-medium text-foreground">
            Add a reply
          </label>
          <textarea
            id="support-reply"
            rows={4}
            value={replyText}
            onChange={(event) => setReplyText(event.target.value)}
            className={inputClass}
            placeholder="Type your message..."
          />
          {replyError && <p className="font-body text-sm text-destructive">{replyError}</p>}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="font-body text-xs text-muted-foreground">Replying reopens the ticket for our team.</p>
            <button
              type="submit"
              disabled={replying}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {replying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send Reply
            </button>
          </div>
        </form>

        <button
          type="button"
          onClick={() => {
            setTicket(null);
            setError("");
          }}
          className="inline-flex items-center gap-2 font-body text-sm text-primary hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Check a different ticket
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submitLookup} className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Check a ticket</h2>
        <p className="font-body text-sm text-muted-foreground mt-1">
          Enter the ticket number and access code you received when you submitted your issue.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="ticket-number" className="font-body text-sm font-medium text-foreground">
            Ticket Number
          </label>
          <input
            id="ticket-number"
            value={ticketNumber}
            onChange={(event) => setTicketNumber(event.target.value)}
            className={inputClass}
            placeholder="SUP-2026-0001"
            autoComplete="off"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="access-code" className="font-body text-sm font-medium text-foreground">
            Access Code
          </label>
          <input
            id="access-code"
            value={accessCode}
            onChange={(event) => setAccessCode(event.target.value)}
            className={inputClass}
            placeholder="Paste your access code"
            autoComplete="off"
          />
        </div>
      </div>

      {error && <p className="font-body text-sm text-destructive">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        Look Up Ticket
      </button>
    </form>
  );
}