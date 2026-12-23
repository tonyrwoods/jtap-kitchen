// Holiday season 2026-27 away window. While it is open, an auto-reply goes out
// to anyone who submits the support portal or the contact form. Mirrors the
// closure dates in src/lib/holidayClosures.js.

const AWAY_START = '2026-12-24';
const AWAY_END = '2027-01-04'; // exclusive: the restaurant reopens this morning

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function isHolidayAwayWindow(date = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(date);
  return today >= AWAY_START && today < AWAY_END;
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