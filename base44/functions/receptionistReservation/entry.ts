import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { authorizeReceptionist, unauthorized, authDiagnostics } from '../../shared/receptionistAuth.js';
import { enforceRateLimit } from '../../shared/rateLimit.js';
import {
  timeToMinutes, isValidReservationTime, isDiningClosedDate, minutesToTime12,
} from '../../shared/reservationAvailability.js';

// Hand-off endpoint for the separate JTAP Voice app: a voice booking that the
// phone agent has already confirmed is pushed here so it lands on the JTAP
// Kitchen Reservations board like any other booking.
//
// The booking is already promised to the guest, so this endpoint stores it even
// if it sits outside our usual service hours or capacity — it never rejects a
// confirmed voice booking. Anything worth knowing comes back in `warnings`.
// Retries are safe: the same voice booking (voice_reservation_id, or the same
// guest/date/time) returns the reservation that already exists.
//
// Auth: the shared receptionist key (x-receptionist-key) or a signed-in admin.

const TABLE_TURN_MINUTES = 120;

function normalizeTime(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return '';
  const m12 = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const mm = m12[2] || '00';
    if (h < 1 || h > 12) return s;
    return `${h}:${mm} ${m12[3]}`;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const h = parseInt(m24[1], 10);
    const mm = parseInt(m24[2], 10);
    if (h > 23 || mm > 59) return s;
    return minutesToTime12(h * 60 + mm);
  }
  return s;
}

function parseOptIn(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : value;
  return [true, 'true', 'yes', 'y', '1'].includes(raw);
}

export default async function (req) {
  // Key-free health check, like receptionistOrder: if this answers JSON the
  // function is reachable and any 401 on a POST is our own key check.
  if (req.method === 'GET') {
    return Response.json({
      ok: true,
      endpoint: 'receptionistReservation',
      accepts: 'POST with a confirmed voice reservation',
      ...authDiagnostics(),
    });
  }

  try {
    const base44 = createClientFromRequest(req);
    if (!(await authorizeReceptionist(req, base44))) return unauthorized(req);

    const body = await req.json().catch(() => ({}));

    const guest_name = String(body.guest_name || body.name || body.customer_name || '').trim();
    const email = String(body.email || body.guest_email || '').trim().toLowerCase();
    const phone = String(body.phone || body.guest_phone || body.mobile || '').trim();
    const date = String(body.date || '').trim();
    const time = normalizeTime(body.time || body.reservation_time);
    const partySize = parseInt(body.party_size ?? body.partySize ?? body.guests ?? body.guest_count, 10);
    const voiceId = String(body.voice_reservation_id || body.reservation_id || body.external_id || '').trim();
    const section = String(body.section || body.preferred_section || '').trim();

    if (!guest_name || !date || !time || !partySize) {
      return Response.json({
        error: 'guest_name, date, time and party_size are required',
      }, { status: 400 });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: 'That email address does not look valid.' }, { status: 400 });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return Response.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 });
    }
    if (partySize < 1 || partySize > 200) {
      return Response.json({ error: 'party_size must be between 1 and 200' }, { status: 400 });
    }

    const limited = await enforceRateLimit(req, base44, 'receptionistReservation', email || phone || 'voice', 20, 600000);
    if (limited) return limited;

    // Idempotency: a retried hand-off returns the reservation already saved.
    const sameSlot = await base44.asServiceRole.entities.Reservation.filter({ date, time });
    const existing = sameSlot.find((r) => {
      if (r.status === 'Cancelled') return false;
      if (voiceId && String(r.admin_notes || '').includes(voiceId)) return true;
      if (email && String(r.email || '').toLowerCase() === email) return true;
      return Boolean(phone) && String(r.phone || '').replace(/\D/g, '') === phone.replace(/\D/g, '');
    });
    if (existing) {
      return Response.json({
        success: true,
        duplicate: true,
        reservation_id: existing.id,
        status: existing.status,
        guest_name: existing.guest_name,
        date: existing.date,
        time: existing.time,
        party_size: existing.party_size,
        table_number: existing.table_number ?? null,
        confirmation_email: existing.confirmation_email_sent_at
          ? 'The guest has already been sent a confirmation email.'
          : 'A confirmation email is sent automatically.',
      });
    }

    // Advisory warnings only — never a reason to drop a confirmed booking.
    const warnings = [];
    const reqMin = timeToMinutes(time);
    const dayOfWeek = new Date(date + 'T00:00:00').getDay();
    if (isDiningClosedDate(date)) {
      warnings.push('JTAP Kitchen is closed for the holiday on that date.');
    }
    if (reqMin === null || !isValidReservationTime(dayOfWeek, reqMin)) {
      warnings.push('That time is outside normal reservation service hours — staff will confirm it.');
    }
    if (!email) {
      warnings.push('No email address was provided, so no confirmation email can be sent.');
    }
    if (partySize > 25) {
      warnings.push('Parties over 25 guests are handled by the event team.');
    }

    // Seat against the floor plan: smallest free table that fits, preferred
    // section when asked. Parties larger than any table are left for staff.
    let tableNumber = null;
    let tableSection = null;
    try {
      const active = await base44.asServiceRole.entities.Reservation.filter({ date });
      const floorTables = await base44.asServiceRole.entities.Table.filter({ is_active: true });
      const fitting = floorTables
        .filter((t) => Number(t.capacity) >= partySize)
        .sort((a, b) => Number(a.capacity) - Number(b.capacity));
      const inSection = section ? fitting.filter((t) => t.section === section) : [];
      const pool = inSection.length > 0 ? inSection : fitting;
      const isFree = (tableNo) => !active.some((r) => {
        if (r.status === 'Cancelled') return false;
        if (Number(r.table_number) !== Number(tableNo)) return false;
        const seated = timeToMinutes(r.time);
        return seated !== null && reqMin !== null && Math.abs(seated - reqMin) < TABLE_TURN_MINUTES;
      });
      const table = pool.find((t) => isFree(t.table_number));
      if (table) {
        tableNumber = Number(table.table_number);
        tableSection = table.section || null;
      }
    } catch (e) {
      console.warn('receptionistReservation table assignment skipped:', e.message);
    }

    const notes = [voiceId ? `Voice reservation ${voiceId}` : '', 'Booked by AI receptionist (phone)']
      .filter(Boolean)
      .join(' · ');

    const reservation = await base44.asServiceRole.entities.Reservation.create({
      guest_name,
      email,
      phone,
      date,
      time,
      party_size: partySize,
      special_requests: String(body.special_requests || body.notes || '').trim().slice(0, 1000),
      sms_opt_in: parseOptIn(body.sms_opt_in),
      status: 'Confirmed',
      confirmed_at: new Date().toISOString(),
      confirm_token: crypto.randomUUID(),
      ...(tableNumber ? { table_number: tableNumber } : {}),
      deposit_amount: 0,
      deposit_status: 'Unpaid',
      admin_notes: notes,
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
      table_section: tableSection,
      warnings,
      confirmation_email: email
        ? 'A confirmation email is sent automatically.'
        : 'No email address, so no confirmation email was sent.',
    });
  } catch (error) {
    console.error('receptionistReservation error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}