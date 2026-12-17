// Shared date/time wording for Google Calendar event details, so reservation
// and banquet events read the same way.

export const pad2 = (n) => String(n).padStart(2, '0');

export function formatDateLabel(isoDate) {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(isoDate);
  return d.toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
}

export function parseTimeMinutes(time) {
  if (!time) return null;
  const s = String(time).trim().toUpperCase();
  const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    if (m12[3] === 'PM' && h !== 12) h += 12;
    if (m12[3] === 'AM' && h === 12) h = 0;
    return h * 60 + parseInt(m12[2], 10);
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
  return null;
}

export function formatTimeLabel(time) {
  const mins = parseTimeMinutes(time);
  if (mins === null) return String(time || '');
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad2(m)} ${ampm}`;
}

// "YYYY-MM-DD" + minutes-from-midnight → Google Calendar dateTime string.
export function toCalendarDateTime(isoDate, minutes) {
  return `${isoDate}T${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}:00`;
}