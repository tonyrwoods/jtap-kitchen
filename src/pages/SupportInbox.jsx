import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { RefreshCw, Search, Inbox } from "lucide-react";
import useRobotsNoindex from "@/hooks/useRobotsNoindex";
import AdminGate from "@/components/AdminGate";
import TicketStatusBadge from "@/components/support/TicketStatusBadge";
import AdminTicketDetail from "@/components/support/AdminTicketDetail";
import { STATUS_OPTIONS, categoryLabel, formatWhen, priorityMeta, TONE_CLASSES } from "@/components/support/supportConstants";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function SupportInboxInner() {
  useRobotsNoindex();
  const [statusTab, setStatusTab] = useState("all");
  const [search, setSearch] = useState("");
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let query = {};
    const term = search.trim();
    if (term) {
      const rx = { $regex: escapeRegex(term), $options: "i" };
      const searchOr = [
        { ticket_number: rx },
        { subject: rx },
        { submitter_email: rx },
        { submitter_name: rx },
      ];
      query = statusTab === "all" ? { $or: searchOr } : { $and: [{ status: statusTab }, { $or: searchOr }] };
    } else if (statusTab !== "all") {
      query = { status: statusTab };
    }

    try {
      const page = await base44.entities.SupportTicket.filter(query, {
        sort: "-last_activity_at",
        limit: 100,
      });
      setTickets(page.items || []);
    } catch {
      setTickets([]);
    }
    setLoading(false);
  }, [statusTab, search]);

  useEffect(() => {
    const timer = setTimeout(() => load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  const openTicket = (ticket) => {
    setSelected(ticket);
    setDetailOpen(true);
  };

  const handleUpdated = (updated) => {
    setSelected(updated);
    load();
  };

  const tabs = [{ value: "all", label: "All" }, ...STATUS_OPTIONS];

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b border-border bg-card px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-heading text-xl font-bold text-foreground">Support Inbox</h1>
          <p className="font-body text-xs text-muted-foreground mt-0.5">
            Customer tickets submitted through the Support Portal
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 border border-border rounded-full font-body text-sm hover:bg-muted transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <Link to="/admin" className="font-body text-sm text-primary hover:underline">
            ← Admin
          </Link>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-6 space-y-5">
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="flex gap-1 bg-muted p-1 rounded-lg flex-wrap">
            {tabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusTab(tab.value)}
                className={`px-3 py-1.5 rounded-md font-body text-xs font-medium transition-all ${
                  statusTab === tab.value
                    ? "bg-background shadow-sm text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tickets..."
              className="w-64 max-w-full rounded-full border border-border bg-background pl-9 pr-4 py-2 font-body text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : tickets.length === 0 ? (
          <div className="text-center py-20 bg-card border border-dashed border-border rounded-2xl">
            <Inbox className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="font-body text-sm text-muted-foreground">
              {search.trim() || statusTab !== "all" ? "No tickets match this filter." : "No support tickets yet."}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {tickets.map((ticket) => {
              const priority = priorityMeta(ticket.priority);
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => openTicket(ticket)}
                  className="w-full text-left bg-card border border-border rounded-2xl px-4 py-3 hover:border-primary/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-body text-xs font-semibold text-primary">
                          {ticket.ticket_number}
                        </span>
                        <span className="font-body text-sm font-medium text-foreground">
                          {ticket.subject}
                        </span>
                      </div>
                      <p className="font-body text-xs text-muted-foreground mt-1 truncate">
                        {ticket.submitter_name} · {ticket.submitter_email}
                        {ticket.company_name ? ` · ${ticket.company_name}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold font-body ${
                          TONE_CLASSES[priority.tone] || TONE_CLASSES.gray
                        }`}
                      >
                        {priority.label}
                      </span>
                      <TicketStatusBadge status={ticket.status} />
                    </div>
                  </div>
                  <div className="flex items-center gap-4 mt-2 font-body text-xs text-muted-foreground">
                    <span>{categoryLabel(ticket.category)}</span>
                    <span>Last activity: {formatWhen(ticket.last_activity_at)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <AdminTicketDetail
        ticket={selected}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        onUpdated={handleUpdated}
      />
    </div>
  );
}

export default function SupportInbox() {
  return (
    <AdminGate>
      <SupportInboxInner />
    </AdminGate>
  );
}