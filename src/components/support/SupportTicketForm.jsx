import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, Send, CheckCircle2, Copy, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { CATEGORY_OPTIONS, PRIORITY_OPTIONS } from "./supportConstants";

const EMPTY = {
  submitter_name: "",
  submitter_email: "",
  company_name: "",
  category: "bug",
  priority: "medium",
  subject: "",
  description: "",
};

const inputClass =
  "w-full rounded-xl border border-border bg-background px-4 py-2.5 font-body text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

// Customer-facing "Report an issue" form. Submits through the public support
// portal API and shows the ticket number + access code once created.
export default function SupportTicketForm({ onView }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);

  const update = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!form.submitter_name.trim() || !form.submitter_email.trim() || !form.subject.trim()) {
      setError("Please fill in your name, email, and subject.");
      return;
    }
    if (form.description.trim().length < 5) {
      setError("Please describe the issue in a little more detail.");
      return;
    }
    setBusy(true);
    try {
      const res = await base44.functions.invoke("supportPortalApi", { action: "submit", ...form });
      if (res.data?.success) {
        setCreated(res.data);
        setForm(EMPTY);
        window.base44NativeBridge?.haptics?.notification("success");
      } else {
        setError(res.data?.error || "Your ticket could not be submitted.");
      }
    } catch (err) {
      setError(err?.response?.data?.error || "Your ticket could not be submitted.");
    }
    setBusy(false);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(created.access_code);
      toast.success("Access code copied");
    } catch {
      toast.error("Could not copy the code. Please select and copy it.");
    }
  };

  if (created) {
    return (
      <div className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 mt-0.5 shrink-0" />
          <div>
            <h2 className="font-heading text-2xl font-bold text-foreground">Ticket submitted</h2>
            <p className="font-body text-sm text-muted-foreground mt-1">
              Our team has been notified. Save the ticket number and access code below so you can check on it later.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-background p-4 space-y-4">
          <div>
            <p className="font-body text-xs uppercase tracking-wide text-muted-foreground">Ticket Number</p>
            <p className="font-heading text-lg font-bold text-foreground">{created.ticket_number}</p>
          </div>
          <div>
            <p className="font-body text-xs uppercase tracking-wide text-muted-foreground">Access Code</p>
            <div className="flex items-center gap-2 mt-1">
              <code className="font-body text-sm text-foreground break-all bg-muted rounded-lg px-3 py-1.5">
                {created.access_code}
              </code>
              <button
                type="button"
                onClick={copyCode}
                aria-label="Copy access code"
                className="p-2 rounded-lg border border-border hover:bg-muted transition-colors shrink-0"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onView?.(created)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 transition-opacity"
          >
            View my ticket <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCreated(null)}
            className="px-5 py-2.5 border border-border rounded-full font-body text-sm hover:bg-muted transition-colors"
          >
            Report another issue
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-5">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Report an issue</h2>
        <p className="font-body text-sm text-muted-foreground mt-1">
          Tell us what happened and we will get back to you by email.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="support-name" className="font-body text-sm font-medium text-foreground">
            Your Name
          </label>
          <input
            id="support-name"
            value={form.submitter_name}
            onChange={update("submitter_name")}
            className={inputClass}
            placeholder="Full name"
            autoComplete="name"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="support-email" className="font-body text-sm font-medium text-foreground">
            Email Address
          </label>
          <input
            id="support-email"
            type="email"
            value={form.submitter_email}
            onChange={update("submitter_email")}
            className={inputClass}
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="support-company" className="font-body text-sm font-medium text-foreground">
          Company (optional)
        </label>
        <input
          id="support-company"
          value={form.company_name}
          onChange={update("company_name")}
          className={inputClass}
          placeholder="Company or organization"
          autoComplete="organization"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="support-category" className="font-body text-sm font-medium text-foreground">
            Category
          </label>
          <select
            id="support-category"
            value={form.category}
            onChange={update("category")}
            className={inputClass}
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="support-priority" className="font-body text-sm font-medium text-foreground">
            Priority
          </label>
          <select
            id="support-priority"
            value={form.priority}
            onChange={update("priority")}
            className={inputClass}
          >
            {PRIORITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="support-subject" className="font-body text-sm font-medium text-foreground">
          Subject
        </label>
        <input
          id="support-subject"
          value={form.subject}
          onChange={update("subject")}
          className={inputClass}
          placeholder="Brief summary of the issue"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="support-description" className="font-body text-sm font-medium text-foreground">
          Description
        </label>
        <textarea
          id="support-description"
          rows={6}
          value={form.description}
          onChange={update("description")}
          className={inputClass}
          placeholder="What happened? Include any details that would help us help you."
        />
      </div>

      {error && <p className="font-body text-sm text-destructive">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {busy ? "Submitting..." : "Submit Ticket"}
      </button>
    </form>
  );
}