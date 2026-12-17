import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { formatDateLabel, formatTimeLabel, parseTimeMinutes, toCalendarDateTime } from '../../shared/calendarEventFormat.js';

// Creates a Google Calendar event on the connected calendar when a Reservation
// becomes Confirmed (admin confirm or guest RSVP confirm), and keeps that event
// in step with the reservation afterwards (date, time, party size, notes).
// Triggered by the "Add Confirmed Reservation to Google Calendar" workflow on
// Reservation create/update. Mirrors addRsvpToCalendar but for Reservation.

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { event } = body;
    if (!event || (event.type !== 'create' && event.type !== 'update')) {
      return Response.json({ skipped: true });
    }
    if (event.entity_name !== 'Reservation') {
      return Response.json({ skipped: true });
    }

    const resId = event?.data?.id;
    if (!resId) {
      return Response.json({ error: 'Missing reservation id' }, { status: 400 });
    }

    // Fetch server-side — never trust the client-supplied event payload.
    const reservations = await base44.asServiceRole.entities.Reservation.filter({ id: resId });
    const reservation = reservations[0];
    if (!reservation) {
      return Response.json({ error: 'Reservation not found' }, { status: 404 });
    }
    if (reservation.status !== 'Confirmed') {
      return Response.json({ skipped: 'Reservation not confirmed' });
    }
    if (!reservation.date) {
      return Response.json({ skipped: 'Reservation has no date' });
    }

    const startMin = parseTimeMinutes(reservation.time);
    const start = startMin !== null ? startMin : 18 * 60;
    const end = startMin !== null ? startMin + 90 : 20 * 60;

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('googlecalendar');

    const descLines = [
      `Date: ${formatDateLabel(reservation.date)}`,
      `Time: ${formatTimeLabel(reservation.time)}`,
      `Guest: ${reservation.guest_name || ''}`,
      `Email: ${reservation.email || ''}`,
      `Party Size: ${reservation.party_size || 1}`,
    ];
    if (reservation.phone) descLines.push(`Phone: ${reservation.phone}`);
    if (reservation.special_requests) descLines.push(`Notes: ${reservation.special_requests}`);

    const eventBody = {
      summary: `Reservation — ${reservation.guest_name || 'Guest'} (Party of ${reservation.party_size || 1})`,
      location: 'JTAP Kitchen — Memphis, TN',
      description: descLines.join('\n'),
      start: { dateTime: toCalendarDateTime(reservation.date, start), timeZone: 'America/Chicago' },
      end: { dateTime: toCalendarDateTime(reservation.date, end), timeZone: 'America/Chicago' },
    };

    const CAL_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
    const headers = {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    };

    // An existing calendar event is updated in place, so a change to the date,
    // time, party size or notes moves the same calendar entry.
    let existingId = reservation.calendar_event_id || null;
    let response = await fetch(
      existingId ? `${CAL_URL}/${encodeURIComponent(existingId)}` : CAL_URL,
      { method: existingId ? 'PATCH' : 'POST', headers, body: JSON.stringify(eventBody) },
    );
    if (existingId && (response.status === 404 || response.status === 410)) {
      // The calendar event was deleted by hand — put it back and store the new id.
      existingId = null;
      response = await fetch(CAL_URL, { method: 'POST', headers, body: JSON.stringify(eventBody) });
    }

    const eventData = await response.json();
    if (!response.ok) {
      console.warn('addReservationToCalendar: Google Calendar API error', eventData);
      return Response.json({ error: 'Google Calendar API error', details: eventData }, { status: 502 });
    }

    if (!existingId) {
      await base44.asServiceRole.entities.Reservation.update(reservation.id, {
        calendar_event_id: eventData.id,
      });
    }

    return Response.json({ success: true, calendar_event_id: eventData.id, updated: Boolean(existingId) });
  } catch (error) {
    console.error('addReservationToCalendar error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}