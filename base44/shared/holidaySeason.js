// Holiday season 2026-27 away window. While it is open, an auto-reply goes out
// to anyone who submits the support portal or the contact form. Mirrors the
// closure dates in src/lib/holidayClosures.js.

// Away auto-reply goes out on the closure dates only.
const AWAY_DATES = new Set(['2026-12-24', '2026-12-25', '2027-01-01']);

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function isHolidayAwayWindow(date = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(date);
  return AWAY_DATES.has(today);
}

// Sends the holiday away message through the HolidayAutoReply template.
// Best effort: never throws, so a mail failure cannot undo a submitted ticket.
export async function sendHolidayAutoReply(base44, { to, name } = {}) {
  const email = String(to || '').trim();
  if (!isHolidayAwayWindow() || !EMAIL_RE.test(email)) return false;
  try {
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: email,
      template_name: 'HolidayAutoReply',
      variables: { first_name: String(name || '').trim().split(/\s+/)[0] || 'there' },
      category: 'transactional',
    });
    return true;
  } catch (err) {
    console.error('sendHolidayAutoReply: email failed', err?.message);
    return false;
  }
}