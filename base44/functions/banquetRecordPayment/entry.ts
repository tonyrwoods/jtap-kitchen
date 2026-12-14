import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import {
  round2,
  paymentStatusFor,
  postLedgerPayment,
  upsertBanquetPayment,
  paymentEntry,
  sendBanquetReceipt,
  chicagoToday,
} from '../../shared/banquetPayments.js';

// Records money received on a banquet (BEO) — or money returned to the client.
// Every movement keeps its own line in the event's payment history, moves the
// paid amount, posts to the Ledger, and emails the client a receipt.
export default async function (req: Request): Promise<Response> {
  try {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });

    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'staff') {
      return Response.json({ error: 'Forbidden — staff only' }, { status: 403 });
    }

    const payload = await req.json().catch(() => ({}));
    const beoId = String(payload.beo_id || '').trim();
    if (!beoId) return Response.json({ error: 'beo_id is required' }, { status: 400 });

    const amount = round2(payload.amount);
    if (!(amount > 0)) return Response.json({ error: 'Enter the amount.' }, { status: 400 });
    const isRefund = payload.is_refund === true;
    const signed = isRefund ? -amount : amount;

    const beo = {
      beo_id: beoId,
      beo_number: String(payload.beo_number || ''),
      event_name: String(payload.event_name || ''),
      client_name: String(payload.client_name || ''),
      client_email: String(payload.client_email || ''),
      client_phone: String(payload.client_phone || ''),
      function_date: String(payload.function_date || ''),
      guests: { guaranteed: payload.guest_count || 0 },
    };

    const found = await base44.entities.BanquetPayment.filter({ beo_id: beoId }, { limit: 1 });
    const record = (found.items || found || [])[0] || null;

    const priorPaid = round2(record?.amount_paid);
    if (isRefund && amount > priorPaid + 0.005) {
      return Response.json({ error: 'A refund cannot be larger than the amount paid on this event.' }, { status: 400 });
    }

    const method = isRefund ? `Refund — ${payload.method || 'original method'}` : payload.method;

    const ledgerSynced = await postLedgerPayment({
      apiKey: secrets.get('JTAP_KITCHEN_API_KEY'),
      beoId,
      beoNumber: beo.beo_number,
      payment: {
        amount: signed,
        date: payload.date || chicagoToday(),
        method,
        reference: payload.reference,
        note: payload.note,
      },
    });

    const entry = paymentEntry({
      amount: signed,
      method,
      reference: payload.reference,
      note: payload.note,
      source: isRefund ? 'Refund' : 'Staff',
      recordedBy: user.full_name || user.email,
      ledgerSynced,
    });

    const paid = Math.max(0, round2(priorPaid + signed));
    const total = round2(record?.total_amount) || round2(payload.total_amount);
    const status = isRefund && paid <= 0.005 ? 'Refunded' : paymentStatusFor(total, paid);

    const saved = await upsertBanquetPayment(base44, beo, {
      total_amount: total,
      amount_paid: paid,
      deposit_status: status,
      last_payment_at: new Date().toISOString(),
      payments: [...(Array.isArray(record?.payments) ? record.payments : []), entry],
      ...(status === 'Paid' ? { payment_link_status: 'Paid' } : {}),
    });

    let receiptSent = false;
    if (!isRefund) {
      receiptSent = await sendBanquetReceipt(base44, {
        to: record?.client_email || beo.client_email,
        clientName: record?.client_name || beo.client_name,
        eventName: record?.event_name || beo.event_name,
        functionDate: record?.event_date || beo.function_date,
        beoNumber: record?.beo_number || beo.beo_number,
        amount,
        method: payload.method,
        total,
        paidToDate: paid,
        remaining: Math.max(0, round2(total - paid)),
        url: record?.payment_link_status === 'Sent' ? record.payment_link_url : '',
      });
    }

    return Response.json({ success: true, entry, record: saved, ledger_synced: ledgerSynced, receipt_sent: receiptSent });
  } catch (error) {
    console.error('banquetRecordPayment: unhandled error', (error as Error).message);
    return Response.json({ error: 'Server error', detail: (error as Error).message }, { status: 500 });
  }
}