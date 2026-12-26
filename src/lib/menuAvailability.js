// Limited-time menu items. An item with available_from / available_until
// (YYYY-MM-DD, inclusive, Memphis time) is only offered between those dates.
// Items without dates are always available.
// Mirrored in base44/shared/menuAvailability.js — the frontend and backend cannot import each other.
export function isMenuItemAvailable(item, now = new Date()) {
  if (!item) return false;
  if (!item.available_from && !item.available_until) return true;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(now);
  if (item.available_from && today < item.available_from) return false;
  if (item.available_until && today > item.available_until) return false;
  return true;
}
