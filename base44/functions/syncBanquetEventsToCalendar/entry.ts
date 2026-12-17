import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { LEDGER_URL, isoDate } from '../../shared/banquetPayments.js';
import { formatDateLabel, formatTimeLabel, parseTimeMinutes, toCalendarDateTime } from '../../shared/calendarEventFormat.js';

// Keeps the banquet (BEO) events from the JTAP Ledger on the connected Google
// Calendar, with the date and time at the top of the event details. Runs daily
// from the "Sync Banquet Events to Google Calendar" workflow and is safe to
// re-run: each BEO is matched by its private beoId on the calendar event, so a
// date, time or guest-count change in the Ledger updates that same event.

const CAL_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Admin access required' }, { status: 403 });

    const apiKey = secrets.get('JTAP_KITCHEN_API_KEY');
    if (!apiKey) return Response.json({ error: 'JTAP_KITCHEN_API_KEY secret is not set' }, { status: 500 });

    const now = new Date();
    const from = isoDate(new Date(now.getTime() - 30 * 86400000));
    const to = isoDate(new Date(now.getTime() + 400 * 86400000));

    const listRes = await fetch(`${LEDGER_URL}?from=${from}&to=${to}`, {
      headers: { 'x-jtap-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!listRes.ok) {
      console.error('syncBanquetEventsToCalendar: Ledger list failed', listRes.status);
      return Response.json({ error: `Ledger request failed (${listRes.status})` }, { status: 502 });
    }
    const beos = (await listRes.json()).reservations || [];

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('googlecalendar');
    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

    let created = 0;
    let updated = 0;
    let failed = 0;

    for (const beo of beos) {
      if (!beo?.beo_id || !beo?.function_date) continue;
      try {
        const startMin = parseTimeMinutes(beo.start_time) ?? 18 * 60;
        const endMin = parseTimeMinutes(beo.end_time) ?? startMin + 120;
        const guests = beo.guests?.expected ?? beo.guests?.guaranteed ?? null;

        const descLines = [
          `Date: ${formatDateLabel(beo.function_date)}`,
          `Time: ${formatTimeLabel(beo.start_time)}${beo.end_time ? ` – ${formatTimeLabel(beo.end_time)}` : ''}`,
        ];
        if (beo.client_name) descLines.push(`Client: ${beo.client_name}`);
        if (beo.client_email) descLines.push(`Email: ${beo.client_email}`);
        if (beo.client_phone) descLines.push(`Phone: ${beo.client_phone}`);
        if (guests) descLines.push(`Guests: ${guests}`);
        if (beo.room) descLines.push(`Room: ${String(beo.room).trim()}`);
        if (beo.beo_number) descLines.push(`BEO: ${beo.beo_number}`);

        const body = {
          summary: `Banquet — ${beo.event_name || 'Event'}${guests ? ` (${guests} guests)` : ''}`,
          location: 'JTAP Kitchen — Memphis, TN',
          description: descLines.join('\n'),
          start: { dateTime: toCalendarDateTime(beo.function_date, startMin), timeZone: 'America/Chicago' },
          end: { dateTime: toCalendarDateTime(beo.function_date, endMin), timeZone: 'America/Chicago' },
          extendedProperties: { private: { beoId: String(beo.beo_id) } },
        };

        // Look for this BEO's existing calendar event (Google needs a time window
        // for an extended-property search, so search around the function date).
        const anchor = Date.parse(`${beo.function_date}T12:00:00Z`);
        const timeMin = new Date(anchor - 45 * 86400000).toISOString();
        const timeMax = new Date(anchor + 45 * 86400000).toISOString();
        const findRes = await fetch(
          `${CAL_URL}?privateExtendedProperty=${encodeURIComponent(`beoId=${beo.beo_id}`)}&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&maxResults=5`,
          { headers },
        );
        const existing = findRes.ok ? ((await findRes.json()).items || [])[0] : null;

        const res = await fetch(
          existing ? `${CAL_URL}/${encodeURIComponent(existing.id)}` : CAL_URL,
          { method: existing ? 'PATCH' : 'POST', headers, body: JSON.stringify(body) },
        );
        if (!res.ok) {
          failed++;
          console.error('syncBanquetEventsToCalendar: Google Calendar error', beo.beo_id, res.status, (await res.text()).slice(0, 200));
          continue;
        }
        if (existing) updated++; else created++;
      } catch (err) {
        failed++;
        console.error('syncBanquetEventsToCalendar: BEO failed', beo.beo_id, err?.message);
      }
    }

    return Response.json({ success: true, total: beos.length, created, updated, failed });
  } catch (error) {
    console.error('syncBanquetEventsToCalendar error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}