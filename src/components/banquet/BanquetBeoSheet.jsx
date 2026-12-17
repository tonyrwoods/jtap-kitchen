import { formatBanquetDate, banquetStatusMeta } from "@/lib/banquetStatus";

// The printed Banquet Event Order document. Rendered only when printing (see
// PrintBeoButton), styled for paper: black text on white, no theme colours.

const LOGO = "https://media.base44.com/images/public/69d2426201cd12d6d2a6db95/2f9d59b8a_smJKLOGO_HR.jpg";

const money = (v) =>
  v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? "—" : `$${Number(v).toFixed(2)}`;

const fmtTime = (t) => {
  if (!t) return "";
  const m = String(t).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(t);
  const h = Number(m[1]);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${h >= 12 ? "PM" : "AM"}`;
};

const fmtShortDate = (d) => {
  if (!d) return "—";
  const dt = new Date(`${d}T12:00:00`);
  return Number.isNaN(dt.getTime())
    ? d
    : dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

const label = (v) =>
  String(v || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase()) || "—";

const dietaryLabel = (d) =>
  typeof d === "string" ? d : d.label || d.diet || d.name || d.type || d.dietary || "Dietary";

const dietaryCount = (d) => (typeof d === "string" ? "" : d.count ?? d.guests ?? d.qty ?? "");

function Field({ label: l, value }) {
  return (
    <div>
      <p className="text-[9px] uppercase tracking-[0.14em] text-neutral-500">{l}</p>
      <p className="text-[12px] font-medium text-black">{value || "—"}</p>
    </div>
  );
}

function SectionTitle({ children }) {
  return (
    <h3 className="text-[10px] font-bold uppercase tracking-[0.18em] text-black border-b border-neutral-300 pb-1 mb-2">
      {children}
    </h3>
  );
}

function MoneyRow({ label: l, value, strong }) {
  return (
    <div className={`flex justify-between gap-6 py-0.5 ${strong ? "font-bold" : ""}`}>
      <span>{l}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

export default function BanquetBeoSheet({ event }) {
  const guests = event.guests || {};
  const lines = Array.isArray(event.lines) ? event.lines : [];
  const dietary = Array.isArray(event.dietary_counts) ? event.dietary_counts : [];
  const cues = Array.isArray(event.culinary_cues) ? event.culinary_cues : [];
  const setup = event.room_setup || {};
  const billing = event.billing || {};
  const totals = event.totals || {};
  const payments = Array.isArray(billing.payments) ? billing.payments : [];
  const status = banquetStatusMeta(event.status).label;
  const linesTotal = lines.reduce((s, l) => s + (Number(l.line_total) || 0), 0);
  const hasSetup = setup.table_shapes || setup.table_count || setup.notes;
  const hasMoney = event.totals || event.billing;

  const guestLine = [
    guests.guaranteed != null ? `${guests.guaranteed} guaranteed` : null,
    guests.expected != null ? `${guests.expected} expected` : null,
    guests.final_actual != null ? `${guests.final_actual} actual` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="bg-white text-black font-body text-[12px] leading-snug">
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-4">
        <div className="flex items-center gap-3">
          <img src={LOGO} alt="" className="h-14 w-14 object-contain" />
          <div>
            <p className="font-heading text-xl font-bold leading-none">JTAP Kitchen</p>
            <p className="text-[9px] uppercase tracking-[0.22em] text-neutral-600 mt-1">Memphis, Tennessee</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-heading text-lg font-bold uppercase tracking-wide">Banquet Event Order</p>
          <p className="font-semibold">
            {event.beo_number}
            {event.revision ? ` · Revision ${event.revision}` : ""}
          </p>
          <p className="text-neutral-600">{status}</p>
        </div>
      </header>

      <section className="mt-5">
        <h2 className="font-heading text-xl font-bold">{event.event_name}</h2>
        <div className="mt-3 grid grid-cols-3 gap-x-6 gap-y-3">
          <Field label="Date" value={formatBanquetDate(event.function_date)} />
          <Field
            label="Time"
            value={event.start_time ? `${fmtTime(event.start_time)}${event.end_time ? ` – ${fmtTime(event.end_time)}` : ""}` : ""}
          />
          <Field label="Room" value={event.room?.trim()} />
          <Field label="Client" value={event.client_name} />
          <Field label="Email" value={event.client_email} />
          <Field label="Phone" value={event.client_phone} />
          <Field label="Guests" value={guestLine} />
          <Field label="Onsite lead" value={event.onsite_lead} />
          <Field label="Event type" value={label(event.event_type)} />
        </div>
      </section>

      {hasSetup && (
        <section className="mt-5">
          <SectionTitle>Room Setup</SectionTitle>
          <div className="grid grid-cols-3 gap-x-6 gap-y-2">
            <Field label="Table shapes" value={setup.table_shapes} />
            <Field label="Table count" value={setup.table_count} />
            <Field label="Setup notes" value={setup.notes} />
          </div>
        </section>
      )}

      <section className="mt-5">
        <SectionTitle>Food &amp; Beverage</SectionTitle>
        {lines.length === 0 ? (
          <p className="text-neutral-600">No food &amp; beverage lines recorded on this event order.</p>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[9px] uppercase tracking-[0.14em] text-neutral-500 border-b border-neutral-300">
                <th className="py-1.5 pr-3 font-semibold">Course / Item</th>
                <th className="py-1.5 px-2 font-semibold text-right w-16">Qty</th>
                <th className="py-1.5 px-2 font-semibold text-right w-20">Unit</th>
                <th className="py-1.5 pl-2 font-semibold text-right w-24">Line total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.index ?? i} className="border-b border-neutral-200 align-top">
                  <td className="py-1.5 pr-3">
                    <p className="font-medium">{l.item}</p>
                    <p className="text-[10px] text-neutral-600">
                      {[l.course, l.service_style].filter(Boolean).join(" · ")}
                    </p>
                    {l.dietary_notes && <p className="text-[10px] text-black mt-0.5">{l.dietary_notes}</p>}
                    {l.notes && <p className="text-[10px] text-neutral-600 mt-0.5">{l.notes}</p>}
                  </td>
                  <td className="py-1.5 px-2 text-right tabular-nums">{l.planned_qty ?? "—"}</td>
                  <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap">{money(l.unit_price)}</td>
                  <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap font-semibold">
                    {money(l.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <td className="pt-2 pr-3 text-right" colSpan={3}>
                  Food &amp; beverage total
                </td>
                <td className="pt-2 pl-2 text-right tabular-nums whitespace-nowrap">{money(linesTotal)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>

      {(dietary.length > 0 || cues.length > 0) && (
        <section className="mt-5 grid grid-cols-2 gap-6">
          <div>
            <SectionTitle>Dietary Counts</SectionTitle>
            {dietary.length === 0 ? (
              <p className="text-neutral-600">None recorded.</p>
            ) : (
              <ul className="space-y-1">
                {dietary.map((d, i) => (
                  <li key={i} className="flex justify-between gap-4">
                    <span className="capitalize">{dietaryLabel(d)}</span>
                    <span className="font-semibold tabular-nums">{dietaryCount(d)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <SectionTitle>Culinary Cues</SectionTitle>
            {cues.length === 0 ? (
              <p className="text-neutral-600">None recorded.</p>
            ) : (
              <ul className="space-y-2">
                {cues.map((c, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="font-semibold tabular-nums shrink-0 w-14">{fmtTime(c.time) || c.time}</span>
                    <div>
                      <p>{c.activity}</p>
                      {c.owner && <p className="text-[10px] text-neutral-600">{c.owner}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {event.kitchen_notes && (
        <section className="mt-5">
          <SectionTitle>Kitchen Notes</SectionTitle>
          <p className="whitespace-pre-line">{event.kitchen_notes}</p>
        </section>
      )}

      {hasMoney && (
        <section className="mt-5 grid grid-cols-2 gap-6">
          <div>
            <SectionTitle>Billing</SectionTitle>
            <div className="text-[11px]">
              <MoneyRow label="Food & beverage subtotal" value={money(totals.subtotal)} />
              <MoneyRow
                label={`Service charge${billing.service_charge_pct ? ` (${Number(billing.service_charge_pct)}%)` : ""}`}
                value={money(totals.service_charge)}
              />
              {Number(billing.room_fee) > 0 && <MoneyRow label="Room fee" value={money(billing.room_fee)} />}
              <MoneyRow
                label={`Sales tax${billing.tax_pct ? ` (${Number(billing.tax_pct)}%)` : ""}`}
                value={money(totals.tax)}
              />
              <div className="border-t border-neutral-300 mt-1 pt-1">
                <MoneyRow label="Total" value={money(totals.total)} strong />
                <MoneyRow label="Deposit paid" value={money(billing.deposit_paid)} />
                <MoneyRow label="Balance due" value={money(totals.balance_due)} strong />
              </div>
            </div>
            {billing.payment_terms && <p className="text-[10px] text-neutral-600 mt-2 leading-relaxed">{billing.payment_terms}</p>}
          </div>

          <div>
            <SectionTitle>Payments Received</SectionTitle>
            {payments.length === 0 ? (
              <p className="text-neutral-600">No payments recorded yet.</p>
            ) : (
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="text-[9px] uppercase tracking-[0.14em] text-neutral-500 border-b border-neutral-300">
                    <th className="py-1 pr-2 font-semibold">Date</th>
                    <th className="py-1 px-2 font-semibold">Method</th>
                    <th className="py-1 pl-2 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p, i) => (
                    <tr key={i} className="border-b border-neutral-200 align-top">
                      <td className="py-1 pr-2 whitespace-nowrap">{fmtShortDate(p.paid_on)}</td>
                      <td className="py-1 px-2">
                        <span className="capitalize">{p.method || "—"}</span>
                        {p.reference && <span className="block text-[10px] text-neutral-600">{p.reference}</span>}
                      </td>
                      <td className="py-1 pl-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {money(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      <p className="mt-6 text-[10px] text-neutral-600 leading-relaxed">
        An 18% gratuity will be charged on all restaurant orders for all events.
      </p>

      <footer className="mt-8 pt-2 border-t border-neutral-300 flex justify-between text-[9px] uppercase tracking-[0.16em] text-neutral-500">
        <span>JTAP Kitchen · Banquet Event Order</span>
        <span>Printed {new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
      </footer>
    </article>
  );
}