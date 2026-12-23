// Builds a .ics calendar file string for an EventPromotion and a helper to
// trigger a browser download. Used so RSVP'd attendees can add the event to
// their own calendar (Google/Apple/Outlook).

function pad(n) { return String(n).padStart(2, '0'); }

function toIcsDate(dateStr) {
  // dateStr = "YYYY-MM-DD" -> "YYYYMMDD"
  return (dateStr || '').replace(/-/g, '');
}

// Accepts both "HH:MM" (events) and "5:00 PM" (reservations).
function parseTime(time) {
  const s = String(time || '').trim().toUpperCase();
  const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = parseInt(m12[2], 10);
    if (m12[3] === 'PM' && h !== 12) h += 12;
    if (m12[3] === 'AM' && h === 12) h = 0;
    return { h, m: min };
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) return { h: parseInt(m24[1], 10), m: parseInt(m24[2], 10) };
  return null;
}

function toIcsDateTime(dateStr, time) {
  // -> "YYYYMMDDTHHMMSS" (floating local time)
  const d = toIcsDate(dateStr);
  if (!d) return '';
  if (!time) return `${d}T000000`;
  const t = parseTime(time);
  if (!t) return `${d}T000000`;
  return `${d}T${pad(t.h)}${pad(t.m)}00`;
}

function nowStamp() {
  const d = new Date();
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeIcs(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

// A timed event with no end time gets a default 2-hour duration instead of
// being turned into an all-day entry (which silently dropped the start time).
function addHoursIcs(dateStr, time, hours) {
  const [y, mo, d] = String(dateStr || '').split('-').map(Number);
  const t = parseTime(time) || { h: 0, m: 0 };
  const dt = new Date(y, (mo || 1) - 1, d || 1, t.h, t.m, 0);
  dt.setHours(dt.getHours() + hours);
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

function buildIcs({ uid, title, date, time, endTime, location, description, durationHours = 2 }) {
  const start = toIcsDateTime(date, time);
  const end = endTime ? toIcsDateTime(date, endTime) : '';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JTAP Kitchen//Event//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}@jtapkitchen.com`,
    `DTSTAMP:${nowStamp()}`,
  ];

  if (time) {
    lines.push(`DTSTART:${start}`, `DTEND:${end || addHoursIcs(date, time, durationHours)}`);
  } else if (start) {
    // No time = all-day event
    lines.push(`DTSTART;VALUE=DATE:${toIcsDate(date)}`);
  }

  lines.push(
    `SUMMARY:${escapeIcs(title)}`,
    `LOCATION:${escapeIcs(location || 'JTAP Kitchen — 3397 Summer Ave, Memphis, TN 38122')}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    'END:VEVENT',
    'END:VCALENDAR'
  );

  return lines.join('\r\n');
}

export function buildEventIcs(promo) {
  const start = toIcsDateTime(promo.date, promo.time);
  const uid = crypto.randomUUID ? crypto.randomUUID() : `${promo.id || start}-${Date.now()}`;
  return buildIcs({
    uid,
    title: promo.title,
    date: promo.date,
    time: promo.time,
    endTime: promo.end_time,
    location: promo.location_label,
    description: promo.subtitle || promo.description || '',
  });
}

// Confirmed table reservation -> calendar entry (90-minute seating).
export function buildReservationIcs(reservation) {
  const uid = crypto.randomUUID ? crypto.randomUUID() : `${reservation.id || reservation.date}-${Date.now()}`;
  return buildIcs({
    uid,
    title: `Dinner at JTAP Kitchen — party of ${reservation.party_size || 1}`,
    date: reservation.date,
    time: reservation.time,
    location: 'JTAP Kitchen — 3397 Summer Ave, Memphis, TN 38122',
    description: reservation.special_requests
      ? `Reservation under ${reservation.guest_name}. Notes: ${reservation.special_requests}`
      : `Reservation under ${reservation.guest_name}.`,
    durationHours: 1.5,
  });
}

export function downloadIcs(filename, icsString) {
  const blob = new Blob([icsString], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.replace(/[^\w.-]+/g, '_');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}