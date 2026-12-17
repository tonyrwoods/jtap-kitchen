// Shared labels, tones, and local-storage helpers for the Support Portal.

export const STATUS_OPTIONS = [
  { value: "open", label: "Open", tone: "blue" },
  { value: "in_progress", label: "In Progress", tone: "yellow" },
  { value: "waiting_on_customer", label: "Waiting on Customer", tone: "purple" },
  { value: "resolved", label: "Resolved", tone: "green" },
  { value: "closed", label: "Closed", tone: "gray" },
];

export const CATEGORY_OPTIONS = [
  { value: "bug", label: "Bug / Something broken" },
  { value: "billing", label: "Billing" },
  { value: "account_access", label: "Account Access" },
  { value: "how_to", label: "How To / Question" },
  { value: "feature_request", label: "Feature Request" },
  { value: "other", label: "Other" },
];

export const PRIORITY_OPTIONS = [
  { value: "low", label: "Low", tone: "green" },
  { value: "medium", label: "Medium", tone: "yellow" },
  { value: "high", label: "High", tone: "red" },
  { value: "urgent", label: "Urgent", tone: "purple" },
];

export const TONE_CLASSES = {
  blue: "bg-blue-100 text-blue-800 border-blue-200",
  yellow: "bg-amber-100 text-amber-800 border-amber-200",
  purple: "bg-purple-100 text-purple-800 border-purple-200",
  green: "bg-emerald-100 text-emerald-800 border-emerald-200",
  gray: "bg-muted text-muted-foreground border-border",
  red: "bg-red-100 text-red-800 border-red-200",
};

export const statusMeta = (value) =>
  STATUS_OPTIONS.find((option) => option.value === value) || STATUS_OPTIONS[0];

export const categoryLabel = (value) =>
  CATEGORY_OPTIONS.find((option) => option.value === value)?.label || "Other";

export const priorityMeta = (value) =>
  PRIORITY_OPTIONS.find((option) => option.value === value) || PRIORITY_OPTIONS[1];

export const LAST_TICKET_KEY = "jtap_support_last_ticket";

export function loadLastTicket() {
  try {
    const raw = window.localStorage.getItem(LAST_TICKET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.ticket_number && parsed?.access_code) return parsed;
  } catch {
    // ignore unreadable storage
  }
  return null;
}

export function saveLastTicket(ticket) {
  try {
    if (!ticket?.ticket_number || !ticket?.access_code) return;
    window.localStorage.setItem(
      LAST_TICKET_KEY,
      JSON.stringify({
        ticket_number: ticket.ticket_number,
        access_code: ticket.access_code,
      }),
    );
  } catch {
    // ignore unavailable storage
  }
}

export function formatWhen(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}