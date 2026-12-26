import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { authorizeReceptionist, unauthorized, authDiagnostics } from '../../shared/receptionistAuth.js';
import { enforceRateLimit } from '../../shared/rateLimit.js';
import { onlineOrderingClosedNotice } from '../../shared/reservationAvailability.js';
import { isMenuItemAvailable } from '../../shared/menuAvailability.js';

// Order intake for the separate ordering page (jtapent.com/order).
//
// That page takes an order but no card, so it posts the order here and the
// ticket lands on the kitchen screen like any other order. Nothing is charged
// and nothing is marked paid: the order stays unpaid and is settled at pickup.
// The caller authenticates with the same shared key as the receptionist tools.
export default async function (req) {
  try {
    // A key-free GET answers whether requests reach this function at all. If
    // this comes back as JSON, the function is being reached and any 401 on a
    // POST is this app's own key check; a bare 401 here means something in
    // front of the function refused the request. No secret value is returned.
    if (req.method === 'GET') {
      return Response.json({
        ok: true,
        endpoint: 'receptionistOrder',
        accepts: 'POST with a JSON order',
        ...authDiagnostics(),
      });
    }

    const base44 = createClientFromRequest(req);
    if (!(await authorizeReceptionist(req, base44))) return unauthorized(req);

    // Holiday blackout: no phone orders while the kitchen is closed.
    const orderingClosed = onlineOrderingClosedNotice();
    if (orderingClosed) {
      return Response.json({ error: orderingClosed }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const customer_name = String(body.customer_name || body.pickup_name || '').trim();
    const pickup_phone = String(body.pickup_phone || body.phone || '').trim();
    const notes = String(body.notes || '').slice(0, 500);
    const items = Array.isArray(body.items) ? body.items : [];

    if (!customer_name) {
      return Response.json({ error: 'customer_name is required' }, { status: 400 });
    }
    if (!pickup_phone) {
      return Response.json({ error: 'pickup_phone is required' }, { status: 400 });
    }
    if (items.length === 0) {
      return Response.json({ error: 'At least one item is required' }, { status: 400 });
    }
    if (items.length > 50) {
      return Response.json({ error: 'Too many items in a single order' }, { status: 400 });
    }
    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 30) {
        return Response.json({ error: `Invalid quantity for ${item.name || 'an item'}` }, { status: 400 });
      }
      if (!String(item.name || '').trim() && !item.menu_item_id) {
        return Response.json({ error: 'Every item needs a name or menu_item_id' }, { status: 400 });
      }
    }

    const limited = await enforceRateLimit(req, base44, 'receptionistOrder', pickup_phone, 10, 600000);
    if (limited) return limited;

    // Price from this app's own menu wherever an item matches, so the bill at
    // pickup is never set by the other app. Items that page carries but this
    // menu does not keep the price sent with them.
    const ids = items.map((i) => i.menu_item_id).filter(Boolean);
    const names = items.map((i) => String(i.name || '').trim()).filter(Boolean);
    const byId = new Map();
    const byName = new Map();
    if (ids.length || names.length) {
      const query = {};
      if (ids.length && names.length) {
        query.$or = [{ id: { $in: ids } }, { name: { $in: names } }];
      } else if (ids.length) {
        query.id = { $in: ids };
      } else {
        query.name = { $in: names };
      }
      const found = await base44.asServiceRole.entities.MenuItem.filter(query, { limit: 200 });
      const page = found.items || found || [];
      for (const menuItem of page) {
        byId.set(menuItem.id, menuItem);
        if (menuItem.name) byName.set(String(menuItem.name).trim().toLowerCase(), menuItem);
      }
    }

    const orderItems = [];
    for (const item of items) {
      const matched = (item.menu_item_id && byId.get(item.menu_item_id))
        || byName.get(String(item.name || '').trim().toLowerCase())
        || null;
      if (matched && !isMenuItemAvailable(matched)) {
        return Response.json({ error: `${matched.name} is not available today` }, { status: 400 });
      }
      const sentPrice = Number(item.unit_price);
      const unit_price = matched
        ? Math.round((Number(matched.price) || 0) * 100) / 100
        : (Number.isFinite(sentPrice) && sentPrice >= 0 ? Math.round(sentPrice * 100) / 100 : null);
      if (unit_price === null) {
        return Response.json({ error: `No price for ${item.name || 'an item'}` }, { status: 400 });
      }
      orderItems.push({
        ...(matched ? { menu_item_id: matched.id } : {}),
        name: String((matched && matched.name) || item.name).trim().slice(0, 120),
        quantity: Number(item.quantity),
        unit_price,
        notes: String(item.notes || '').slice(0, 200),
      });
    }

    // Only a clear yes counts as consent to a ready text.
    const rawOptIn = typeof body.sms_opt_in === 'string'
      ? body.sms_opt_in.trim().toLowerCase()
      : body.sms_opt_in;
    const smsOptIn = [true, 'true', 'yes', 'y', '1'].includes(rawOptIn);

    const order = await base44.asServiceRole.entities.Order.create({
      items: orderItems,
      status: 'New',
      priority: 'Normal',
      customer_name,
      pickup_name: customer_name,
      pickup_phone,
      order_type: 'takeout',
      payment_status: 'unpaid',
      sms_opt_in: smsOptIn,
      notes: [notes, 'Ordered at jtapent.com'].filter(Boolean).join(' · '),
    });

    const subtotal = Math.round(
      orderItems.reduce((sum, i) => sum + i.unit_price * i.quantity, 0) * 100,
    ) / 100;

    return Response.json({
      success: true,
      order_id: order.id,
      status: order.status,
      subtotal,
      payment: 'unpaid — collected at pickup',
      sms_opt_in: smsOptIn,
    });
  } catch (error) {
    console.error('receptionistOrder error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}