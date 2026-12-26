import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { X, Plus, Minus, Trash2, ShoppingBag, CheckCircle, Loader2, UtensilsCrossed, Store, Info, Receipt } from "lucide-react";
import ConsentLinks from "@/components/ConsentLinks";
import { getHolidayClosureForDate } from "@/lib/holidayClosures";
import { toast } from "sonner";

export default function MenuCartModal({
  items,
  quantities,
  notes,
  tableNumber,
  tableToken,
  onClose,
  onUpdateQty,
  onUpdateNotes,
  onClear,
}) {
  // Dine-in orders are only accepted with the signed token from a table QR code,
  // so a guest who arrived without one can order takeout only.
  const canOrderToTable = Boolean(tableToken);
  // Holiday blackout: the kitchen is closed, so online ordering is paused.
  const orderingClosed = Boolean(getHolidayClosureForDate(new Date()));
  const [mode, setMode] = useState(tableToken ? "dine_in" : "takeout");
  const [customerName, setCustomerName] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [tableNum, setTableNum] = useState(tableNumber || "");
  const [partySize, setPartySize] = useState("");
  const [pickupName, setPickupName] = useState("");
  const [pickupPhone, setPickupPhone] = useState("");
  const [notifySms, setNotifySms] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState(null);
  // Set once a takeout order exists but its payment page did not open, so the
  // guest can retry paying without placing a second order.
  const [pendingOrderId, setPendingOrderId] = useState(null);

  const startTakeoutCheckout = async (orderId) => {
    const checkoutRes = await base44.functions.invoke("create-takeout-checkout", { orderId });
    if (checkoutRes.data?.redirectUrl) {
      window.location.href = checkoutRes.data.redirectUrl;
      return true;
    }
    toast.error("Could not start payment. Your order is saved but not paid.");
    return false;
  };

  const selectedItems = items.filter((i) => quantities[i.id] > 0);
  const total = selectedItems.reduce((sum, i) => sum + i.price * quantities[i.id], 0);
  const itemCount = selectedItems.reduce((sum, i) => sum + quantities[i.id], 0);

  const handlePlaceOrder = async () => {
    // The order already exists from an earlier attempt — only the payment is missing.
    if (pendingOrderId) {
      setPlacing(true);
      try {
        await startTakeoutCheckout(pendingOrderId);
      } catch (err) {
        toast.error("Could not start payment: " + (err.message || "unknown error"));
      }
      setPlacing(false);
      return;
    }
    if (mode === "dine_in" && !tableNum) {
      toast.error("Please enter your table number");
      return;
    }
    if (mode === "takeout") {
      if (!pickupName.trim()) { toast.error("Please enter your name"); return; }
      if (!pickupPhone.trim()) { toast.error("Please enter your phone number"); return; }
    }
    if (selectedItems.length === 0) {
      toast.error("Your cart is empty");
      return;
    }
    const missingChoice = selectedItems.find((i) => i.notes_prompt && !(notes[i.id] || "").trim());
    if (missingChoice) {
      toast.error(`${missingChoice.name}: ${missingChoice.notes_prompt}`);
      return;
    }
    setPlacing(true);
    try {
      const orderItems = selectedItems.map((i) => ({
        menu_item_id: i.id,
        quantity: quantities[i.id],
        notes: notes[i.id] || "",
      }));

      const orderRes = await base44.functions.invoke("submitMenuOrder", {
        table_number: mode === "dine_in" ? Number(tableNum) : null,
        table_token: mode === "dine_in" ? tableToken : undefined,
        party_size: partySize ? Number(partySize) : undefined,
        items: orderItems,
        customer_name: customerName,
        notes: orderNotes,
        order_type: mode,
        pickup_name: mode === "takeout" ? pickupName : undefined,
        pickup_phone: mode === "takeout" ? pickupPhone : undefined,
        sms_opt_in: mode === "takeout" ? notifySms : false,
      });

      if (!orderRes.data?.success) {
        toast.error(orderRes.data?.error || "Could not place order");
        setPlacing(false);
        return;
      }


      if (mode === "takeout") {
        const orderId = orderRes.data.order_id;
        let redirecting = false;
        try {
          redirecting = await startTakeoutCheckout(orderId);
        } catch (err) {
          toast.error("Could not start payment: " + (err.message || "unknown error"));
        }
        // Only flag the order as awaiting payment when checkout did not open, so a
        // successful redirect never flashes the "Try payment again" state. The placed
        // order is kept either way, so a retry pays it instead of creating a second one.
        if (!redirecting) setPendingOrderId(orderId);
        setPlacing(false);
        return;
      } else {
        setPlaced(orderRes.data.order_id || "confirmed");
        onClear();
        toast.success("Order sent to the kitchen!");
      }
    } catch (err) {
      // The server rejects with a specific reason (e.g. a missing table token);
      // surface that instead of the raw status code.
      toast.error(err?.response?.data?.error || "Could not place order: " + (err.message || "unknown error"));
    }
    setPlacing(false);
  };

  // Rendered on the document body so the page's sticky header, fixed nav bar and
  // mobile tab bar can never paint over the order sheet and hide its pay button.
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-card w-full sm:max-w-md max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-primary" />
            <h2 className="font-heading text-lg font-semibold">Your Order</h2>
            {itemCount > 0 && <span className="bg-primary text-primary-foreground text-xs font-bold px-2 py-0.5 rounded-full">{itemCount}</span>}
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-muted rounded-full transition-colors" aria-label="Close cart"><X className="w-5 h-5" /></button>
        </div>

        {!placed && !pendingOrderId && (canOrderToTable ? (
          <div className="flex gap-1 p-3 bg-muted/30 border-b border-border">
            <button onClick={() => setMode("dine_in")} className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-medium transition-all ${mode === "dine_in" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
              <UtensilsCrossed className="w-4 h-4" /> Dine In
            </button>
            <button onClick={() => setMode("takeout")} className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-medium transition-all ${mode === "takeout" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
              <Store className="w-4 h-4" /> Takeout
            </button>
          </div>
        ) : (
          <div className="flex items-start gap-1.5 px-5 py-3 bg-muted/30 border-b border-border">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
            <p className="font-body text-xs text-muted-foreground">
              This is a pickup order. To send an order to your table, scan the QR code on the table.
            </p>
          </div>
        ))}

        {placed ? (
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4"><CheckCircle className="w-9 h-9 text-green-600" /></div>
            <h3 className="font-heading text-xl font-bold mb-2">Order Sent!</h3>
            <p className="font-body text-sm text-muted-foreground mb-1">Your order for Table {tableNum}{partySize ? ` (${partySize} people)` : ""} has been sent to the kitchen.</p>
            <p className="font-body text-xs text-muted-foreground mb-6">Your server will bring it out shortly. You can pay whenever you're ready.</p>
            {tableToken && (
              <Link
                to={`/pay-at-table?table=${encodeURIComponent(tableNum || "")}&token=${encodeURIComponent(tableToken)}`}
                className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90"
              >
                <Receipt className="w-4 h-4" /> Make Payment
              </Link>
            )}
            <button onClick={onClose} className="mt-2 px-6 py-2.5 border border-border rounded-full font-body text-sm font-medium hover:bg-muted">Done</button>
          </div>
        ) : selectedItems.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center">
            <ShoppingBag className="w-12 h-12 text-muted-foreground/30 mb-3" />
            <p className="font-body text-sm text-muted-foreground">Your cart is empty.</p>
            <p className="font-body text-xs text-muted-foreground mt-1">Add items from the menu to get started.</p>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {selectedItems.map((item) => (
                <div key={item.id} className="border border-border rounded-xl p-3">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-body text-sm font-medium leading-tight">{item.name}</p>
                      <p className="font-body text-xs text-muted-foreground">${Number(item.price).toFixed(2)} each</p>
                    </div>
                    <span className="font-heading text-sm font-semibold shrink-0">${(item.price * quantities[item.id]).toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button onClick={() => onUpdateQty(item.id, quantities[item.id] - 1)} className="w-7 h-7 rounded-full bg-muted hover:bg-muted/70 flex items-center justify-center" aria-label="Decrease quantity"><Minus className="w-3.5 h-3.5" /></button>
                      <span className="font-body text-sm font-semibold w-6 text-center">{quantities[item.id]}</span>
                      <button onClick={() => onUpdateQty(item.id, quantities[item.id] + 1)} className="w-7 h-7 rounded-full bg-primary text-primary-foreground hover:opacity-90 flex items-center justify-center" aria-label="Increase quantity"><Plus className="w-3.5 h-3.5" /></button>
                    </div>
                    <button onClick={() => onUpdateQty(item.id, 0)} className="p-1.5 text-muted-foreground hover:text-destructive transition-colors" aria-label="Remove item"><Trash2 className="w-4 h-4" /></button>
                  </div>
                  {item.notes_prompt && (
                    <label htmlFor={`item-notes-${item.id}`} className="block mt-2 font-body text-xs font-semibold text-foreground">
                      {item.notes_prompt} *
                    </label>
                  )}
                  <input id={`item-notes-${item.id}`} maxLength={200} className="w-full mt-2 border border-border rounded-lg px-2.5 py-1.5 text-xs bg-background font-body" placeholder={item.notes_prompt ? "Type your choices here" : "Notes (e.g. no onions, extra sauce)"} value={notes[item.id] || ""} onChange={(e) => onUpdateNotes(item.id, e.target.value)} />
                </div>
              ))}
            </div>

            <div className="border-t border-border px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3 shrink-0 bg-card rounded-b-3xl">
              {mode === "dine_in" ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-body text-xs text-muted-foreground mb-1 block">Table #</label>
                      <input type="number" inputMode="numeric" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" value={tableNum} onChange={(e) => setTableNum(e.target.value)} placeholder="e.g. 5" />
                    </div>
                    <div>
                      <label className="font-body text-xs text-muted-foreground mb-1 block">Number of People</label>
                      <input type="number" inputMode="numeric" min="1" max="50" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" value={partySize} onChange={(e) => setPartySize(e.target.value)} placeholder="e.g. 4" />
                    </div>
                  </div>
                  <input type="text" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Your name (optional)" />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-body text-xs text-muted-foreground mb-1 block">Pickup Name *</label>
                      <input type="text" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" value={pickupName} onChange={(e) => setPickupName(e.target.value)} placeholder="Your name" />
                    </div>
                    <div>
                      <label className="font-body text-xs text-muted-foreground mb-1 block">Phone *</label>
                      <input type="tel" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" value={pickupPhone} onChange={(e) => setPickupPhone(e.target.value)} placeholder="(555) 123-4567" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-body text-xs text-muted-foreground mb-1 block">Number of People</label>
                      <input type="number" inputMode="numeric" min="1" max="50" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" value={partySize} onChange={(e) => setPartySize(e.target.value)} placeholder="e.g. 4" />
                    </div>
                    <div>
                      <label className="font-body text-xs text-muted-foreground mb-1 block">Name (optional)</label>
                      <input type="text" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Your name" />
                    </div>
                  </div>
                  <label className="flex items-start gap-2 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-primary"
                      checked={notifySms}
                      onChange={(e) => setNotifySms(e.target.checked)}
                    />
                    <span className="font-body text-xs text-muted-foreground leading-snug">
                      Text me when my order is ready. Up to 2 msgs per order. Msg &amp; data rates may apply. Reply STOP to opt out.
                    </span>
                  </label>
                </div>
              )}
              <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background font-body" placeholder="Order notes (optional)" value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} />
              <ConsentLinks text="By placing this order you agree to our" />
              <div className="flex items-center justify-between">
                <span className="font-body text-sm text-muted-foreground">Subtotal</span>
                <span className="font-heading text-xl font-bold">${total.toFixed(2)}</span>
              </div>
              {mode === "takeout" && (
                <p className="font-body text-xs text-muted-foreground text-right -mt-1">Sales tax added at payment.</p>
              )}
              {orderingClosed ? (
                <p className="rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-center font-body text-xs text-muted-foreground">
                  JTAP Kitchen is closed today for the holiday, so online ordering is paused. Please order another day. Thank you!
                </p>
              ) : (
                <>
                  <button onClick={handlePlaceOrder} disabled={placing} className="w-full py-3 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-all flex items-center justify-center gap-2">
                    {placing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    {placing ? "Processing…" : pendingOrderId ? "Try payment again" : mode === "takeout" ? "Pay & Place Order" : "Place Order"}
                  </button>
                  {pendingOrderId ? (
                    <p className="text-center font-body text-xs text-destructive">Your order is saved but not paid. Finish payment to send it to the kitchen.</p>
                  ) : mode === "takeout" ? (
                    <p className="text-center font-body text-xs text-muted-foreground">You'll be redirected to secure checkout to pay for your order.</p>
                  ) : null}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}