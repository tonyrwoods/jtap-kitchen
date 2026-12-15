import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { authorizeReceptionist, unauthorized } from '../../shared/receptionistAuth.js';
import { enforceRateLimit } from '../../shared/rateLimit.js';
import {
  timeToMinutes, isValidReservationTime, dayServiceLabel,
  overlappingCovers, ACTIVE_STATUSES, windowForTime, capacityForWindow,
  isDiningClosedDate, minutesToTime12,
} from '../../shared/reservationAvailability.js';

// A seated party holds its table for this long before the table is offered again.
const TABLE_TURN_MINUTES = 120;

const OPENING_DATE = '2026-08-12';

// AI receptionist tool: book a table for a guest who is on the phone.
// Enforces the same service-hours, capacity and duplicate rules as the website
// booking form. It never takes payment — deposits stay with the guest's own
// checkout link.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    if (!(await authorizeReceptionist(req, base44))) return unauthorized();

    const body = await req.json().catch(() => ({}));
    const guest_name = String(body.guest_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const date = String(body.date || '').trim();
    const time = String(body.time || '').trim();
    const partySize = parseInt(body.party_size, 10);

    if (!guest_name || !email || !phone || !date || !time || !partySize) {
      return Response.json({
        error: 'guest_name, email, phone, date, time and party_size are required',
      }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: 'That email address does not look valid. Please read it back to the guest.' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return Response.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 });
    }
    if (partySize < 1 || partySize > 50) {
      return Response.json({ error: 'party_size must be between 1 and 50. Larger parties are handled by the event team.' }, { status: 400 });
    }

    const limited = await enforceRateLimit(req, base44, 'receptionistBookTable', email, 5, 600000);
    if (limited) return limited;

    if (date < OPENING_DATE) {
      return Response.json({ error: 'Reservations open August 12, 2026. Please choose a date on or after that.' }, { status: 400 });
    }

    if (isDiningClosedDate(date)) {
      return Response.json({
        error: 'JTAP Kitchen is closed for the holiday on that date, so there are no reservations available. Offer another day.',
      }, { status: 400 });
    }

    const reqMin = timeToMinutes(time);
    const dayOfWeek = new Date(date + 'T00:00:00').getDay();
    if (reqMin === null || !isValidReservationTime(dayOfWeek, reqMin)) {
      const hours = dayServiceLabel(dayOfWeek);
      return Response.json({
        error: hours
          ? `That time is outside our service hours. On that day we serve ${hours}.`
          : 'Tuesdays and Wednesdays are reserved for Event Center private events, so we do not take table reservations those days. Offer another date, or hand off to the event team to book the Event Center.',
      }, { status: 400 });
    }

    const existing = await base44.asServiceRole.entities.Reservation.filter({ email, date, time });
    if (existing.find((r) => r.status !== 'Cancelled')) {
      return Response.json({
        error: 'That guest already has a reservation for this date and time.',
        duplicate: true,
      }, { status: 409 });
    }

    const settingsList = await base44.asServiceRole.entities.AppSettings.list();
    const settings = settingsList[0] || {};
    const durationMinutes = Number(settings.dining_duration_minutes) || 90;

    const win = windowForTime(dayOfWeek, reqMin);
    const capacity = capacityForWindow(settings, win?.name);
    const active = await base44.asServiceRole.entities.Reservation.filter({
      date,
      status: { $in: ACTIVE_STATUSES },
    });
    const covers = overlappingCovers(active, reqMin, durationMinutes);
    if (covers + partySize > capacity) {
      return Response.json({
        error: 'That time is fully booked. Offer the guest a different time.',
        full: true,
      }, { status: 409 });
    }

    // Seat the party against the floor plan: the smallest table that fits, in the
    // guest's preferred section when they have one. A table stays out of play for
    // TABLE_TURN_MINUTES after another party is seated at it. When every fitting
    // table is taken at that time, offer another time instead of confirming.
    const floorTables = await base44.asServiceRole.entities.Table.filter({ is_active: true });
    const fitting = floorTables
      .filter((t) => Number(t.capacity) >= partySize)
      .sort((a, b) => Number(a.capacity) - Number(b.capacity));
    const requestedSection = String(body.section || body.preferred_section || '').trim();
    const inSection = requestedSection ? fitting.filter((t) => t.section === requestedSection) : [];
    const tablePool = inSection.length > 0 ? inSection : fitting;

    const tableIsFree = (tableNumber, startMin) => !active.some((r) => {
      if (Number(r.table_number) !== Number(tableNumber)) return false;
      const seated = timeToMinutes(r.time);
      return seated !== null && Math.abs(seated - startMin) < TABLE_TURN_MINUTES;
    });

    const assignedTable = tablePool.find((t) => tableIsFree(t.table_number, reqMin));

    if (tablePool.length > 0 && !assignedTable) {
      const slotInterval = Number(settings.slot_interval_minutes) || 30;
      const suggestions = [];
      if (win) {
        for (let m = win.open; m <= win.close; m += slotInterval) {
          if (Math.abs(m - reqMin) < slotInterval) continue;
          if (overlappingCovers(active, m, durationMinutes) + partySize > capacity) continue;
          const free = tablePool.find((t) => tableIsFree(t.table_number, m));
          if (free) suggestions.push({ minutes: m, time: minutesToTime12(m) });
        }
      }
      suggestions.sort((a, b) => Math.abs(a.minutes - reqMin) - Math.abs(b.minutes - reqMin));
      const options = suggestions.slice(0, 3).map((s) => s.time);
      return Response.json({
        error: options.length
          ? `Every table that seats ${partySize} is taken at that time. Offer the guest ${options.join(' or ')} instead.`
          : `Every table that seats ${partySize} is taken at that time, and no other time that day has one free. Offer another date, or hand off to the event team.`,
        full: true,
        available_times: options,
      }, { status: 409 });
    }

    const tableNumber = assignedTable ? Number(assignedTable.table_number) : null;

    // A guest agrees out loud on the call, so the voice agent may forward the
    // answer as "yes"/"true" rather than a real boolean. Anything short of a
    // clear yes leaves it false — no text without consent.
    const rawOptIn = typeof body.sms_opt_in === 'string'
      ? body.sms_opt_in.trim().toLowerCase()
      : body.sms_opt_in;
    const smsOptIn = [true, 'true', 'yes', 'y', '1'].includes(rawOptIn);
    const reservation = await base44.asServiceRole.entities.Reservation.create({
      guest_name,
      email,
      phone,
      date,
      time,
      party_size: partySize,
      special_requests: String(body.special_requests || '').trim(),
      sms_opt_in: smsOptIn,
      status: 'Confirmed',
      confirmed_at: new Date().toISOString(),
      confirm_token: crypto.randomUUID(),
      ...(tableNumber ? { table_number: tableNumber } : {}),
      deposit_amount: 0,
      deposit_status: 'Unpaid',
      admin_notes: 'Booked by AI receptionist (phone)',
    });

    return Response.json({
      success: true,
      reservation_id: reservation.id,
      status: reservation.status,
      guest_name,
      date,
      time,
      party_size: partySize,
      table_number: tableNumber,
      table_section: assignedTable ? assignedTable.section : null,
      seating: tableNumber
        ? `Seated at table ${tableNumber}${assignedTable.section ? ` in ${assignedTable.section}` : ''}.`
        : 'This party is larger than any single table, so staff will arrange the seating. Do not promise a specific table.',
      sms_opt_in: smsOptIn,
      confirmation_email: 'A confirmation email is sent automatically.',
      confirmation_sms: smsOptIn && phone
        ? 'A confirmation text is sent to the guest now, and a reminder text the day before.'
        : 'No text will be sent because the guest did not opt in. Do not promise texts.',
    });
  } catch (error) {
    console.error('receptionistBookTable error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}