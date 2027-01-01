// Date helpers for promotions. A promotion can span several days: it starts on
// `date` and, when `end_date` is set, is listed through the end of that day.
// All dates are plain Memphis (America/Chicago) calendar dates, YYYY-MM-DD.
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function parse(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return null;
  return { y, m, d };
}

// Last day the promotion is listed: its end date when it spans days,
// otherwise its own date.
export function promoLastDay(p) {
  const start = p?.date || "";
  const end = p?.end_date || "";
  return end && end > start ? end : start;
}

// True while the promotion should still be listed for the given Memphis date.
export function isPromoListed(p, today) {
  const last = promoLastDay(p);
  return !!last && last >= today;
}

// True when the given Memphis date falls within the promotion's run.
export function promoRunsOn(p, dateStr) {
  if (!p?.date || !dateStr) return false;
  return p.date <= dateStr && dateStr <= promoLastDay(p);
}

// "January 2 – 15, 2027", "December 31, 2026", "January 30 – February 2, 2027".
export function formatPromoDateRange(p) {
  const s = parse(p?.date);
  if (!s) return "";
  const e = parse(promoLastDay(p));
  if (!e || (e.y === s.y && e.m === s.m && e.d === s.d)) {
    return `${MONTHS[s.m - 1]} ${s.d}, ${s.y}`;
  }
  if (e.y === s.y && e.m === s.m) return `${MONTHS[s.m - 1]} ${s.d} – ${e.d}, ${s.y}`;
  if (e.y === s.y) return `${MONTHS[s.m - 1]} ${s.d} – ${MONTHS[e.m - 1]} ${e.d}, ${s.y}`;
  return `${MONTHS[s.m - 1]} ${s.d}, ${s.y} – ${MONTHS[e.m - 1]} ${e.d}, ${e.y}`;
}

// Compact day label for a card's date badge: "2–15" for a multi-day
// promotion within one month, otherwise just the start day.
export function promoDayBadge(p) {
  const s = parse(p?.date);
  if (!s) return "";
  const e = parse(promoLastDay(p));
  if (e && e.y === s.y && e.m === s.m && e.d !== s.d) return `${s.d}–${e.d}`;
  return String(s.d);
}