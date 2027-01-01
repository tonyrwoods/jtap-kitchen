// Keeps a guest's table-booking entries across the sign-in redirect, the same
// way the event RSVP page does. Stored in sessionStorage, scoped to the surface
// that started it ("book" = Reserve a Table page, "home" = home page panel).
// The text message consent tick is deliberately never saved.
const KEY = "jtap-reservation-draft";

export function saveReservationDraft(source, draft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ source, ...draft }));
  } catch {
    // storage unavailable — the guest just retypes
  }
}

export function hasReservationDraft(source) {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return false;
    return JSON.parse(raw).source === source;
  } catch {
    return false;
  }
}

// Reads and removes the draft so it is used exactly once.
export function takeReservationDraft(source) {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    sessionStorage.removeItem(KEY);
    return d.source === source ? d : null;
  } catch {
    return null;
  }
}

export function clearReservationDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
}