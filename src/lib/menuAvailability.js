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

// Before its first day, an item flagged show_coming_soon is shown on the menu
// but cannot be ordered. It becomes orderable on available_from by itself.
export function isMenuItemComingSoon(item, now = new Date()) {
  if (!item?.show_coming_soon || !item.available_from) return false;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(now);
  return today < item.available_from;
}

export function menuItemStartLabel(item) {
  const start = new Date(`${item.available_from}T12:00:00`);
  return start.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}
