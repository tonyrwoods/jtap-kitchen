// Cancels takeout carts that were never paid for.
// The guest got as far as "Pay & Place Order" but never finished on the payment
// page. A checkout session expires within minutes, so a cart still unpaid after
// two hours is dead: it clutters the Online Orders dashboard and keeps a table's
// QR bill showing a balance that will never be paid.
//
// Called by the "Hourly Abandoned Order Cleanup" workflow as an admin.

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

const ABANDON_AFTER_MS = 2 * 60 * 60 * 1000;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    const cutoff = new Date(Date.now() - ABANDON_AFTER_MS).toISOString();

    const page = await base44.asServiceRole.entities.Order.filter(
      { status: 'Pending Payment', order_type: 'takeout' },
      { limit: 200 }
    );
    const unpaid = page.items || [];
    const stale = unpaid.filter((o) => o.created_date && o.created_date < cutoff);

    let cancelled = 0;
    for (const order of stale) {
      // payment_status stays "unpaid" — this cart was never charged.
      await base44.asServiceRole.entities.Order.update(order.id, { status: 'Cancelled' });
      cancelled++;
    }

    console.log(`abandonedOrderCleanup: cancelled ${cancelled} of ${unpaid.length} unpaid takeout orders (cutoff ${cutoff})`);
    return Response.json({ success: true, cancelled, checked: unpaid.length, cutoff });
  } catch (error) {
    console.error('abandonedOrderCleanup error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});