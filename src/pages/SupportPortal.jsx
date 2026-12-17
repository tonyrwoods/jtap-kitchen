import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LifeBuoy, PlusCircle, Search } from "lucide-react";
import SupportTicketForm from "@/components/support/SupportTicketForm";
import SupportTicketLookup from "@/components/support/SupportTicketLookup";
import { loadLastTicket, saveLastTicket } from "@/components/support/supportConstants";

// Public Support Portal (no account needed). Guests report an issue and check
// their ticket with the ticket number + access code. The last ticket is kept
// in localStorage so a returning guest lands straight on it.
export default function SupportPortal() {
  const [tab, setTab] = useState(null);
  const [lookupSeed, setLookupSeed] = useState(null);

  useEffect(() => {
    document.title = "Support Portal — JTAP Kitchen";
    const saved = loadLastTicket();
    if (saved) {
      setLookupSeed(saved);
      setTab("lookup");
    } else {
      setTab("new");
    }
  }, []);

  const handleCreated = (created) => {
    saveLastTicket(created);
    setLookupSeed({ ticket_number: created.ticket_number, access_code: created.access_code });
  };

  const handleView = (created) => {
    handleCreated(created);
    setTab("lookup");
  };

  const tabClass = (active) =>
    `inline-flex items-center gap-2 px-4 py-2 rounded-lg font-body text-sm font-medium transition-all ${
      active ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="https://base44.app/api/apps/69d2426201cd12d6d2a6db95/files/mp/public/69d2426201cd12d6d2a6db95/1bfc7de20_59d7d09ac_JKLOGO_HR-web.png"
              alt="JTAP Kitchen Logo"
              className="h-10 w-10 rounded-full object-cover border border-primary/30"
            />
            <span className="font-heading text-lg font-semibold text-foreground">JTAP Kitchen</span>
          </Link>
          <Link
            to="/support"
            className="font-body text-sm text-muted-foreground hover:text-primary transition-colors"
          >
            Help Center
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10 space-y-6">
        <div className="flex items-start gap-3">
          <LifeBuoy className="w-7 h-7 text-primary mt-1 shrink-0" />
          <div>
            <h1 className="font-heading text-3xl font-bold text-foreground">Support Portal</h1>
            <p className="font-body text-sm text-muted-foreground mt-1">
              Report an issue and track its status. No account needed.
            </p>
          </div>
        </div>

        {tab && (
          <>
            <div className="flex gap-1 bg-muted p-1 rounded-xl w-fit">
              <button type="button" onClick={() => setTab("new")} className={tabClass(tab === "new")}>
                <PlusCircle className="w-4 h-4" /> Report an issue
              </button>
              <button type="button" onClick={() => setTab("lookup")} className={tabClass(tab === "lookup")}>
                <Search className="w-4 h-4" /> Check a ticket
              </button>
            </div>

            {tab === "new" ? (
              <SupportTicketForm onView={handleView} />
            ) : (
              <SupportTicketLookup initialTicket={lookupSeed} />
            )}
          </>
        )}
      </main>
    </div>
  );
}