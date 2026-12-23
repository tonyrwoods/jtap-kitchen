// Status badge styling for banquet (BEO) event orders coming from the JTAP Ledger.
export const BANQUET_STATUS = {
  draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
  tentative: { label: "Tentative", className: "bg-amber-100 text-amber-800" },
  confirmed: { label: "Confirmed", className: "bg-blue-100 text-blue-800" },
  issued: { label: "Issued", className: "bg-blue-100 text-blue-800" },
  signed: { label: "Signed", className: "bg-blue-100 text-blue-800" },
  in_progress: { label: "In Service", className: "bg-amber-100 text-amber-800" },
  completed: { label: "Completed", className: "bg-green-100 text-green-800" },
  reconciled: { label: "Reconciled", className: "bg-green-100 text-green-800" },
  cancelled: { label: "Cancelled", className: "bg-red-100 text-red-800" },
};

export const banquetStatusMeta = (status) =>
  BANQUET_STATUS[status] || {
    label: String(status || "—").replace(/_/g, " "),
    className: "bg-muted text-muted-foreground",
  };

const PAYMENT_STATUS = {
  Unpaid: "bg-muted text-muted-foreground",
  Partial: "bg-amber-100 text-amber-800",
  Paid: "bg-green-100 text-green-800",
  Refunded: "bg-red-100 text-red-800",
};

export const paymentStatusMeta = (status) => ({
  label: status || "Unpaid",
  className: PAYMENT_STATUS[status] || "bg-muted text-muted-foreground",
});

export const formatBanquetDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};