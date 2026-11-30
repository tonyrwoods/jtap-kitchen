import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { enforceRateLimit } from '../../shared/rateLimit.js';
import {
  timeToMinutes, isValidReservationTime, dayServiceLabel,
  overlappingCovers, ACTIVE_STATUSES, windowForTime, capacityForWindow,
  isDiningClosedDate,
} from '../../shared/reservationAvailability.js';

const OPENING_DATE = '2026-08-12';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Sign in required to book a reservation.' }, { status: 401 });
    const body = await req.json();
    const { guest_name, email, phone, date, time, party_size, special_requests, sms_opt_in } = body;

    if (!guest_name || !email || !date || !time || !party_size) {
      return Response.json({ error: 'Missing required fields.' }, { status: 400 });
    }

    const limited = await enforceRateLimit(req, base44, 'submitReservation', email.toLowerCase(), 3, 600000);
    if (limited) return limited;

    if (date < OPENING_DATE) {
      return Response.json({ error: 'Reservations open August 12, 2026. Please select a date on or after that.' }, { status: 400 });
    }

    // Duplicate-booking guard (service role — RLS would otherwise hide other guests' records).
    const existing = await base44.asServiceRole.entities.Reservation.filter({ email, date, time });
    if (existing.find(r => r.status !== 'Cancelled')) {
      return Response.json({ error: 'You already have a reservation for this date and time. Check your inbox for the confirmation link.' }, { status: 409 });
    }

    // Capacity + service-hours settings.
    const settings = await base44.asServiceRole.entities.AppSettings.list();
    const durationMinutes = Number(settings[0]?.dining_duration_minutes) || 90;

    // Day-aware service-hours guard: the reservation must start within one of
    // the day's service windows (brunch / lunch / dinner), matching the slots
    // the booking UI offers — replaces the stale single dinner-only window.
    if (isDiningClosedDate(date)) {
      return Response.json({ error: 'JTAP Kitchen is closed for the holiday on that date, so there are no reservations available. Please choose another day.' }, { status: 400 });
    }

    const reqMin = timeToMinutes(time);
    const dayOfWeek = new Date(date + 'T00:00:00').getDay();
    if (!isValidReservationTime(dayOfWeek, reqMin)) {
      const hours = dayServiceLabel(dayOfWeek);
      return Response.json({
        error: hours
          ? `Reservations for that day are available during ${hours}. Please choose a valid time.`
          : 'Tuesdays and Wednesdays are reserved for Event Center private events, so we do not take table reservations those days. Please choose another date, or contact us to book the Event Center.',
      }, { status: 400 });
    }

    const win = windowForTime(dayOfWeek, reqMin);
    const capacity = capacityForWindow(settings[0], win?.name);

    // Turn-window cover count: sum party_size of every active reservation on
    // this date whose dining window overlaps the requested window, then
    // enforce the restaurant's max seating capacity.
    const active = await base44.asServiceRole.entities.Reservation.filter({ date, status: { $in: ACTIVE_STATUSES } });
    const covers = overlappingCovers(active, reqMin, durationMinutes);
    if (covers + Number(party_size) > capacity) {
      return Response.json({ error: 'Sorry, we are fully booked for that time. Please choose a different time.' }, { status: 409 });
    }

    // Large parties (over 25 guests) MUST pay up front: a $300 non-refundable
    // booking fee plus the per-guest refundable deposit. The booking is then
    // sent to the restaurant manager for approval instead of auto-confirming.
    // Smaller parties keep the optional guarantee deposit.
    const LARGE_PARTY_THRESHOLD = 25;
    const LARGE_PARTY_FEE = 300;
    const partySizeNum = Number(party_size);
    const depositEnabled = settings[0]?.reservation_deposit_enabled === true;
    const minPartySize = Number(settings[0]?.reservation_deposit_min_party_size) || 4;
    const depositPerGuest = Number(settings[0]?.reservation_deposit_amount) || 10;
    const isLargeParty = partySizeNum > LARGE_PARTY_THRESHOLD;
    const depositAvailable = depositEnabled && partySizeNum >= minPartySize;
    const wantsDeposit = !isLargeParty && depositAvailable && body.guarantee_deposit === true;
    const largePartyFee = isLargeParty ? LARGE_PARTY_FEE : 0;
    const depositAmount = isLargeParty
      ? LARGE_PARTY_FEE + depositPerGuest * partySizeNum
      : (wantsDeposit ? depositPerGuest * partySizeNum : 0);
    const requiresPayment = isLargeParty || wantsDeposit;

    const confirm_token = crypto.randomUUID();
    const reservation = await base44.asServiceRole.entities.Reservation.create({
      guest_name,
      email,
      phone: phone || '',
      date,
      time,
      party_size: Number(party_size),
      special_requests: special_requests || '',
      sms_opt_in: !!sms_opt_in,
      status: requiresPayment ? 'Pending Payment' : 'Confirmed',
      confirmed_at: requiresPayment ? null : new Date().toISOString(),
      confirm_token,
      deposit_amount: depositAmount,
      large_party_fee: largePartyFee,
      deposit_status: 'Unpaid',
    });

    return Response.json({
      success: true,
      reservation,
      large_party: isLargeParty,
      large_party_fee: largePartyFee,
      deposit_required: requiresPayment,
      deposit_available: !isLargeParty && depositAvailable && !wantsDeposit,
      deposit_per_guest: depositPerGuest,
      deposit_amount: isLargeParty ? depositAmount : (depositAvailable ? depositPerGuest * partySizeNum : 0),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}