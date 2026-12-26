import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { enforceRateLimit } from '../../shared/rateLimit.js';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const token = body?.token;
    if (!token) return Response.json({ error: 'token required' }, { status: 400 });

    const rl = await enforceRateLimit(req, base44, 'reservation-lookup', token, 20, 600000);
    if (rl) return rl;

    // Try reservation holder (confirm_token)
    const reservations = await base44.asServiceRole.entities.Reservation.filter({ confirm_token: token });
    if (reservations[0]) {
      const reservation = reservations[0];
      const companions = await base44.asServiceRole.entities.ReservationInvite.filter({ reservation_id: reservation.id });

      // Deposit / guarantee payment info for the guest's reservation page.
      const settingsRows = await base44.asServiceRole.entities.AppSettings.list();
      const st = settingsRows[0] || {};
      const perGuest = Number(st.reservation_deposit_amount) || 10;
      const minParty = Number(st.reservation_deposit_min_party_size) || 4;
      const partySize = Number(reservation.party_size) || 0;
      const paid = reservation.deposit_status === 'Paid';
      const paidAmount = Number(reservation.amount_paid) || 0;
      const recordedDue = Number(reservation.deposit_amount) || 0;
      const largePartyFee = Number(reservation.large_party_fee) || 0;
      const guaranteeApplies = st.reservation_deposit_enabled === true && partySize >= minParty;
      const deposit = {
        paid,
        paidAmount: paid ? (paidAmount || recordedDue) : 0,
        amountDue: paid ? 0 : recordedDue,
        largePartyFee,
        perGuest,
        guaranteeApplies,
        guaranteeAmount: guaranteeApplies ? Math.round(perGuest * partySize * 100) / 100 : 0,
      };

      return Response.json({ mode: 'holder', reservation, companions, deposit });
    }

    // Try companion (invite_token)
    const invites = await base44.asServiceRole.entities.ReservationInvite.filter({ invite_token: token });
    if (invites[0]) {
      const invite = invites[0];
      const linked = await base44.asServiceRole.entities.Reservation.filter({ id: invite.reservation_id });
      return Response.json({ mode: 'companion', invite, reservation: linked[0] || null });
    }

    return Response.json({ error: 'Not found' }, { status: 404 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}