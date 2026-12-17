// Client-facing "your Banquet Event Order has been updated" email, built from
// the BEO record pulled from the JTAP Ledger. Shared so every send path renders
// the same branded message.

import { esc, money } from './banquetPayments.js';

const moneyOrDash = (v) =>
  v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '—' : money(v);

const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

const fmtTime = (t) => {
  if (!t) return '';
  const m = String(t).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(t);
  const h = Number(m[1]);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
};

const detailRow = (label, value) =>
  value
    ? `<tr>
        <td style="padding:5px 14px 5px 0;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#78736d;white-space:nowrap;vertical-align:top">${esc(label)}</td>
        <td style="padding:5px 0;font-size:15px;color:#1c1a17">${esc(value)}</td>
      </tr>`
    : '';

const totalRow = (label, value, strong) =>
  `<tr>
    <td style="padding:4px 0;font-size:14px;color:${strong ? '#1c1a17' : '#555'};${strong ? 'font-weight:700' : ''}">${esc(label)}</td>
    <td style="padding:4px 0;font-size:14px;text-align:right;white-space:nowrap;color:#1c1a17;${strong ? 'font-weight:700' : ''}">${esc(value)}</td>
  </tr>`;

export function buildBeoUpdateEmail(beo) {
  const firstName = String(beo.client_name || '').trim().split(/\s+/)[0] || 'there';
  const lines = Array.isArray(beo.lines) ? beo.lines : [];
  const totals = beo.totals || {};
  const billing = beo.billing || {};
  const guests = beo.guests || {};
  const guestCount = guests.guaranteed ?? guests.expected ?? null;
  const timeLabel = beo.start_time
    ? `${fmtTime(beo.start_time)}${beo.end_time ? ` – ${fmtTime(beo.end_time)}` : ''}`
    : '';

  const details = [
    detailRow('Date', fmtDate(beo.function_date)),
    detailRow('Time', timeLabel),
    detailRow('Room', beo.room ? String(beo.room).trim() : ''),
    detailRow('Guests', guestCount != null ? String(guestCount) : ''),
    detailRow('BEO number', beo.beo_number || ''),
  ].join('');

  const lineRows = lines
    .map(
      (l) => `<tr>
        <td style="padding:9px 10px 9px 0;border-bottom:1px solid #eee;font-size:14px;color:#1c1a17;vertical-align:top">
          <strong>${esc(l.item)}</strong>
          ${
            l.course || l.service_style
              ? `<div style="font-size:12px;color:#78736d">${esc([l.course, l.service_style].filter(Boolean).join(' · '))}</div>`
              : ''
          }
          ${l.dietary_notes ? `<div style="font-size:12px;color:#78736d">${esc(l.dietary_notes)}</div>` : ''}
        </td>
        <td style="padding:9px 8px;border-bottom:1px solid #eee;font-size:14px;text-align:right;white-space:nowrap;vertical-align:top">${esc(l.planned_qty ?? '—')}</td>
        <td style="padding:9px 8px;border-bottom:1px solid #eee;font-size:14px;text-align:right;white-space:nowrap;vertical-align:top">${esc(moneyOrDash(l.unit_price))}</td>
        <td style="padding:9px 0 9px 8px;border-bottom:1px solid #eee;font-size:14px;text-align:right;white-space:nowrap;font-weight:700;vertical-align:top">${esc(moneyOrDash(l.line_total))}</td>
      </tr>`
    )
    .join('');

  const linesHtml = lines.length
    ? `<p style="margin:26px 0 8px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c48931;font-weight:700">Food &amp; Beverage</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
        <tr>
          <td style="padding:0 10px 6px 0;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#78736d">Item</td>
          <td style="padding:0 8px 6px;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#78736d;text-align:right">Qty</td>
          <td style="padding:0 8px 6px;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#78736d;text-align:right">Unit</td>
          <td style="padding:0 0 6px 8px;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#78736d;text-align:right">Total</td>
        </tr>
        ${lineRows}
      </table>`
    : '';

  const totalRows = [
    totalRow('Food & beverage subtotal', moneyOrDash(totals.subtotal)),
    totalRow(
      `Service charge${billing.service_charge_pct ? ` (${Number(billing.service_charge_pct)}%)` : ''}`,
      moneyOrDash(totals.service_charge)
    ),
    Number(billing.room_fee) > 0 ? totalRow('Room fee', moneyOrDash(billing.room_fee)) : '',
    totalRow(
      `Sales tax${billing.tax_pct ? ` (${Number(billing.tax_pct)}%)` : ''}`,
      moneyOrDash(totals.tax)
    ),
    totalRow('Total', moneyOrDash(totals.total), true),
    totalRow('Deposit paid', moneyOrDash(billing.deposit_paid)),
    totalRow('Balance due', moneyOrDash(totals.balance_due), true),
  ].join('');

  const hasMoney = beo.totals || beo.billing;
  const moneyHtml = hasMoney
    ? `<p style="margin:26px 0 8px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c48931;font-weight:700">Payment Summary</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb">
        ${totalRows}
      </table>
      ${
        billing.payment_terms
          ? `<p style="margin:14px 0 0;font-size:13px;line-height:1.7;color:#78736d">${esc(billing.payment_terms)}</p>`
          : ''
      }`
    : '';

  const subject = `Your updated Banquet Event Order — ${beo.event_name || beo.beo_number || 'JTAP Kitchen'}`;

  const body = `<div style="font-family:Inter,Arial,Helvetica,sans-serif;color:#1c1a17;line-height:1.6;max-width:600px;margin:0 auto">
  <div style="background:#c48931;color:#000;padding:20px 28px;border-radius:24px 24px 0 0">
    <p style="margin:0;font-size:18px;font-weight:700">JTAP Kitchen</p>
  </div>
  <div style="border:1px solid #e5e7eb;border-top:0;border-radius:0 0 24px 24px;padding:28px">
    <p style="margin:0 0 8px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c48931;font-weight:700">Banquet Event Order</p>
    <h1 style="margin:0 0 18px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;color:#1c1a17">Your banquet event order has been updated</h1>
    <p style="margin:0 0 14px">Hi ${esc(firstName)},</p>
    <p style="margin:0 0 20px">Here is the latest version of your banquet event order for <strong>${esc(beo.event_name || 'your event')}</strong>${beo.beo_number ? ` (${esc(beo.beo_number)})` : ''}, with the most recent updates included.</p>
    ${
      details
        ? `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;margin:0 0 6px">
            ${details}
          </table>`
        : ''
    }
    ${linesHtml}
    ${moneyHtml}
    <p style="margin:16px 0 0;font-size:13px;line-height:1.7;color:#78736d">An 18% gratuity will be charged on all restaurant orders for all events.</p>
    <p style="margin:22px 0 0">If anything looks different from what you expected, reply to this email or call us at 901-213-8085 and we will update your order.</p>
    <p style="margin:20px 0 0;color:#78736d;font-size:13px">— The JTAP Kitchen Events Team<br/>info@jtapkitchen.com | 901-213-8085</p>
  </div>
</div>`;

  return { subject, body };
}