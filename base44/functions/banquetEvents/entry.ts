import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

// Staff proxy for the JTAP Ledger banquet (BEO) API. The Ledger is the single
// source of truth for planned and prepared portions, so prep saves are forwarded
// there instead of being stored in this app.
const LEDGER_URL = 'https://jtapledger.base44.app/functions/beoKitchenApi';
const SERVICE_STATUSES = ['in_progress', 'completed'];

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const isIsoDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'staff') {
      return Response.json({ error: 'Forbidden — staff only' }, { status: 403 });
    }

    const apiKey = secrets.get('JTAP_KITCHEN_API_KEY');
    if (!apiKey) {
      return Response.json({ error: 'JTAP_KITCHEN_API_KEY secret is not set' }, { status: 500 });
    }

    const payload = await req.json().catch(() => ({}));
    const op = payload.op || 'list';

    if (op === 'list') {
      const today = new Date();
      const from = isIsoDate(payload.from) ? payload.from : isoDate(today);
      const to = isIsoDate(payload.to) ? payload.to : isoDate(new Date(today.getTime() + 365 * 86400000));

      const res = await fetch(`${LEDGER_URL}?from=${from}&to=${to}`, {
        headers: { 'x-jtap-api-key': apiKey },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        console.error('Banquet list failed:', res.status, await res.text());
        return Response.json({ error: `Ledger request failed (${res.status})` }, { status: 502 });
      }
      const data = await res.json();
      return Response.json({ events: data.reservations || [] });
    }

    const beoId = typeof payload.beo_id === 'string' ? payload.beo_id.trim() : '';
    if (!beoId) return Response.json({ error: 'beo_id is required' }, { status: 400 });

    let body: Record<string, unknown>;

    if (op === 'prep') {
      const rawLines = Array.isArray(payload.lines) ? payload.lines : [];
      if (rawLines.length === 0) return Response.json({ error: 'No lines to save' }, { status: 400 });
      if (rawLines.length > 200) return Response.json({ error: 'Too many lines' }, { status: 400 });

      const lines = rawLines.map((l: any) => ({
        index: Number(l?.index),
        prepared_qty:
          l?.prepared_qty === null || l?.prepared_qty === '' || l?.prepared_qty === undefined
            ? null
            : Number(l.prepared_qty),
        notes: typeof l?.notes === 'string' ? l.notes.slice(0, 500) : '',
      }));

      const invalid = lines.some(
        (l) =>
          !Number.isInteger(l.index) ||
          l.index < 0 ||
          (l.prepared_qty !== null && !(Number.isFinite(l.prepared_qty) && l.prepared_qty >= 0))
      );
      if (invalid) return Response.json({ error: 'Invalid line values' }, { status: 400 });

      body = { action: 'prep', beo_id: beoId, lines };
    } else if (op === 'service') {
      if (!SERVICE_STATUSES.includes(payload.status)) {
        return Response.json({ error: 'status must be in_progress or completed' }, { status: 400 });
      }
      body = { action: 'service', beo_id: beoId, status: payload.status };
    } else {
      return Response.json({ error: 'Unknown operation' }, { status: 400 });
    }

    const res = await fetch(LEDGER_URL, {
      method: 'POST',
      headers: { 'x-jtap-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    if (!res.ok) {
      console.error('Banquet write failed:', op, res.status, text);
      return Response.json(
        { error: `Ledger rejected the update (${res.status})`, detail: text.slice(0, 300) },
        { status: 502 }
      );
    }

    let result: unknown = null;
    try {
      result = JSON.parse(text);
    } catch {
      result = text;
    }
    return Response.json({ success: true, result });
  } catch (error) {
    console.error('Banquet function error:', (error as Error).message);
    return Response.json({ error: 'Server error', detail: (error as Error).message }, { status: 500 });
  }
}