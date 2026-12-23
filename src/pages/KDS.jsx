import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import useRobotsNoindex from "@/hooks/useRobotsNoindex";
import { motion, AnimatePresence } from "framer-motion";
import { ChefHat, AlertTriangle, Clock, CheckCircle, Wifi, WifiOff, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import StaffGate from "@/components/StaffGate";
import KdsCancelOrderDialog from "@/components/kds/KdsCancelOrderDialog";
import KdsRefundsDue from "@/components/kds/KdsRefundsDue";

// Play a short audible beep when a new order arrives (kitchens are noisy)
function playOrderChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    osc.type = "sine";
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch { /* AudioContext not available */ }
}

// Only show New + Preparing on KDS (Ready goes to expeditor/server)
const KDS_STATUSES = ["New", "Preparing", "Ready"];

const STATUS_CONFIG = {
  New:       { border: "border-blue-500",   bg: "bg-blue-950",   badge: "bg-blue-500",   text: "text-blue-300",   btnBg: "bg-blue-500 hover:bg-blue-400",   btnLabel: "START PREPARING", next: "Preparing" },
  Preparing: { border: "border-amber-500",  bg: "bg-amber-950",  badge: "bg-amber-500",  text: "text-amber-300",  btnBg: "bg-amber-500 hover:bg-amber-400",  btnLabel: "MARK READY",      next: "Ready" },
  Ready:     { border: "border-green-500",  bg: "bg-green-950",  badge: "bg-green-500",  text: "text-green-300",  btnBg: "bg-green-500 hover:bg-green-400",  btnLabel: "MARK SERVED",     next: "Served" },
};

function useElapsed(createdDate) {
  const [mins, setMins] = useState(0);
  useEffect(() => {
    const calc = () => setMins(Math.floor((Date.now() - new Date(createdDate)) / 60000));
    calc();
    const id = setInterval(calc, 30000);
    return () => clearInterval(id);
  }, [createdDate]);
  return mins;
}

function ElapsedBadge({ createdDate }) {
  const mins = useElapsed(createdDate);
  const urgent = mins >= 15;
  const warning = mins >= 8;
  return (
    <span className={`flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${
      urgent ? "bg-red-500 text-white animate-pulse" :
      warning ? "bg-yellow-500 text-black" :
      "bg-white/10 text-white/60"
    }`}>
      <Clock className="w-3 h-3" />
      {mins < 1 ? "just now" : `${mins}m`}
    </span>
  );
}

function KDSCard({ order, onAdvance, onRecall, onCancel }) {
  const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.New;
  const isRush = order.priority === "Rush";
  const mins = useElapsed(order.created_date);
  const isUrgent = mins >= 15;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.88 }}
      transition={{ duration: 0.2 }}
      className={`flex flex-col rounded-2xl border-2 ${cfg.border} ${cfg.bg} overflow-hidden ${isRush || isUrgent ? "ring-2 ring-red-500 ring-offset-2 ring-offset-gray-900" : ""}`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2 flex-wrap">
          {order.order_type === "takeout" ? (
            <span className="flex items-center gap-1 text-white font-heading font-bold text-lg">
              <ShoppingBag className="w-4 h-4 text-amber-400" />
              {order.pickup_name || order.customer_name || "Takeout"}
            </span>
          ) : (
            <span className="text-white font-heading font-bold text-xl">T{order.table_number}</span>
          )}
          {order.party_size > 0 && (
            <span className="text-white/50 font-body text-xs">{order.party_size} people</span>
          )}
          {order.server_name && (
            <span className="text-white/50 font-body text-xs">{order.server_name}</span>
          )}
          {isRush && (
            <span className="flex items-center gap-1 bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
              <AlertTriangle className="w-3 h-3" /> RUSH
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <ElapsedBadge createdDate={order.created_date} />
          {order.payment_status === "paid" && (
            <span className="flex items-center gap-1 bg-emerald-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
              <CheckCircle className="w-3 h-3" /> PAID IN FULL
            </span>
          )}
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full text-white ${cfg.badge}`}>
            {order.status.toUpperCase()}
          </span>
        </div>
      </div>

      {/* Items */}
      <div className="flex-1 px-4 py-3 space-y-2">
        {(order.items || []).map((item, i) => (
          <div key={i} className="flex items-start gap-3">
            <span className={`font-heading font-bold text-2xl leading-none shrink-0 ${cfg.text}`}>
              ×{item.quantity}
            </span>
            <div className="min-w-0">
              <p className="text-white font-body font-semibold text-base leading-tight">{item.name}</p>
              {item.notes && (
                <p className="text-white/50 font-body text-xs italic mt-0.5">{item.notes}</p>
              )}
            </div>
          </div>
        ))}
        {order.notes && (
          <p className="text-yellow-300 font-body text-xs italic border-t border-white/10 pt-2 mt-2">
            📝 {order.notes}
          </p>
        )}
      </div>

      {/* Action Button */}
      <div className="px-4 pb-4 pt-1 space-y-2">
        <button
          onClick={() => onAdvance(order.id, cfg.next)}
          className={`w-full py-3 rounded-xl font-body font-bold text-sm text-white transition-colors ${cfg.btnBg}`}
        >
          {cfg.btnLabel}
        </button>
        <div className="flex items-center justify-between gap-2">
          {order.status !== "New" ? (
            <button
              onClick={() => onRecall(order)}
              className="py-1.5 px-2 rounded-xl font-body text-xs text-white/40 hover:text-white/70 transition-colors"
            >
              ← Recall
            </button>
          ) : (
            <span />
          )}
          <button
            onClick={() => onCancel(order)}
            className="py-1.5 px-3 rounded-xl font-body text-xs font-semibold text-red-300 hover:bg-red-500/20 transition-colors"
          >
            Cancel order
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function LaneColumn({ status, orders, onAdvance, onRecall, onCancel }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <div className="flex flex-col min-w-0 flex-1">
      {/* Lane Header */}
      <div className={`flex items-center gap-2 px-4 py-3 rounded-xl mb-3 ${cfg.badge}`}>
        <span className="text-white font-body font-bold text-sm uppercase tracking-widest">{status}</span>
        <span className="ml-auto bg-white/20 text-white text-xs font-bold rounded-full px-2.5 py-0.5">
          {orders.length}
        </span>
      </div>

      <div className="space-y-3 overflow-y-auto flex-1" style={{ maxHeight: "calc(100vh - 160px)" }}>
        <AnimatePresence>
          {orders.length === 0 ? (
            <div className="flex items-center justify-center py-16">
              <p className={`font-body text-sm ${cfg.text} opacity-40`}>No orders</p>
            </div>
          ) : (
            orders.map(order => (
              <KDSCard
                key={order.id}
                order={order}
                onAdvance={onAdvance}
                onRecall={onRecall}
                onCancel={onCancel}
              />
            ))
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function KDS() {
  return (
    <StaffGate>
      <KDSInner />
    </StaffGate>
  );
}

function KDSInner() {
  useRobotsNoindex();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [newAlert, setNewAlert] = useState(false);
  const alertTimer = useRef(null);

  const knownIds = useRef(new Set());
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [markingRefundId, setMarkingRefundId] = useState(null);

  const load = async () => {
    try {
      const data = await base44.entities.Order.list("-created_date", 300);
      // On first load, just seed the known set silently.
      // On subsequent polls, alert + chime for any new order we haven't seen.
      if (!loading && knownIds.current.size > 0) {
        for (const o of data) {
          if (!knownIds.current.has(o.id) && o.status !== "Served" && o.status !== "Cancelled") {
            const label = o.order_type === "takeout"
              ? `Takeout — ${o.pickup_name || o.customer_name || "Guest"}`
              : `Table ${o.table_number}`;
            toast("🔔 New order — " + label, { duration: 4000 });
            playOrderChime();
          }
        }
      }
      data.forEach(o => knownIds.current.add(o.id));
      setOrders(data);
      setConnected(true);
    } catch (err) {
      // A dropped connection or server hiccup must not crash the kitchen screen.
      // The 30s poll retries automatically, so keep the last known orders on screen.
      console.warn("KDS: order refresh failed", err?.message);
      setConnected(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();

    const unsub = base44.entities.Order.subscribe((event) => {
      setConnected(true);
      if (event.type === "create") {
        setOrders(prev => [event.data, ...prev]);
        // Flash new order alert + audible chime
        setNewAlert(true);
        clearTimeout(alertTimer.current);
        alertTimer.current = setTimeout(() => setNewAlert(false), 3000);
        playOrderChime();
        const label = event.data.order_type === "takeout"
          ? `Takeout — ${event.data.pickup_name || event.data.customer_name || "Guest"}`
          : `Table ${event.data.table_number}`;
        toast("🔔 New order — " + label, { duration: 4000 });
      } else if (event.type === "update") {
        setOrders(prev => prev.map(o => o.id === event.id ? event.data : o));
      } else if (event.type === "delete") {
        setOrders(prev => prev.filter(o => o.id !== event.id));
      }
    });

    // Connectivity heartbeat
    const heartbeat = setInterval(() => {
      setConnected(true); // If sub is running, we're connected
    }, 10000);

    // Polling fallback: re-fetch orders every 30s in case the realtime
    // subscription misses an order created by the backend service role
    // (submitMenuOrder), which some realtime backends don't broadcast.
    const pollInterval = setInterval(load, 30000);

    return () => {
      unsub();
      clearInterval(heartbeat);
      clearInterval(pollInterval);
      clearTimeout(alertTimer.current);
    };
  }, []);

  const handleAdvance = async (id, nextStatus) => {
    try {
      await base44.entities.Order.update(id, { status: nextStatus });
      if (nextStatus === "Ready") toast.success("✅ Order ready — notify server!");
      if (nextStatus === "Served") toast.success("🍽️ Order served!");
    } catch (err) {
      console.warn("KDS: status update failed", err?.message);
      setConnected(false);
      toast.error("Couldn't update that order — try again");
    }
  };

  const handleRecall = async (order) => {
    const prev = { New: null, Preparing: "New", Ready: "Preparing" };
    const previousStatus = prev[order.status];
    if (!previousStatus) return;
    try {
      await base44.entities.Order.update(order.id, { status: previousStatus });
      toast("↩️ Order recalled to " + previousStatus);
    } catch (err) {
      console.warn("KDS: recall failed", err?.message);
      setConnected(false);
      toast.error("Couldn't recall that order — try again");
    }
  };

  // Cancelling a ticket removes it from the board. A paid order also records the
  // refund as due, so the money is never lost track of when food is voided.
  const handleCancelOrder = async (reason) => {
    if (!cancelTarget) return;
    const subtotal = (cancelTarget.items || []).reduce(
      (sum, i) => sum + (Number(i.unit_price) || 0) * (Number(i.quantity) || 0),
      0
    );
    const wasPaid = cancelTarget.payment_status === "paid";
    setCancelling(true);
    try {
      await base44.entities.Order.update(cancelTarget.id, {
        status: "Cancelled",
        cancelled_at: new Date().toISOString(),
        cancel_reason: reason || null,
        ...(wasPaid
          ? { refund_status: "Refund Due", refund_amount: Math.round(subtotal * 100) / 100 }
          : {}),
      });
      toast.success(
        wasPaid
          ? `Order cancelled — $${subtotal.toFixed(2)} refund recorded as due.`
          : "Order cancelled."
      );
      setCancelTarget(null);
    } catch (err) {
      console.warn("KDS: cancel failed", err?.message);
      toast.error("Couldn't cancel that order — try again");
    }
    setCancelling(false);
  };

  const handleMarkRefunded = async (order) => {
    setMarkingRefundId(order.id);
    try {
      await base44.entities.Order.update(order.id, { refund_status: "Refunded" });
      toast.success("Refund marked as completed.");
    } catch (err) {
      console.warn("KDS: refund update failed", err?.message);
      toast.error("Couldn't update that refund — try again");
    }
    setMarkingRefundId(null);
  };

  // Only show real kitchen work in KDS lanes (exclude Served and Cancelled)
  const activeOrders = orders.filter(o => o.status !== "Served" && o.status !== "Cancelled");
  const grouped = KDS_STATUSES.reduce((acc, s) => {
    acc[s] = activeOrders.filter(o => o.status === s);
    return acc;
  }, {});

  const totalActive = activeOrders.length;
  const rushCount = activeOrders.filter(o => o.priority === "Rush").length;

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col select-none">
      {/* KDS Header */}
      <div className={`flex items-center justify-between px-6 py-3 border-b border-white/10 transition-colors ${newAlert ? "bg-blue-900" : "bg-gray-950"}`}>
        <div className="flex items-center gap-3">
          <ChefHat className="w-6 h-6 text-primary" />
          <div>
            <h1 className="font-heading text-lg font-bold text-white">Kitchen Display System</h1>
            <p className="font-body text-xs text-white/40">
              {totalActive} active · {rushCount > 0 ? <span className="text-red-400 font-semibold">{rushCount} RUSH</span> : "no rush orders"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <KdsRefundsDue
            orders={orders}
            markingId={markingRefundId}
            onMarkRefunded={handleMarkRefunded}
          />
          <div className={`flex items-center gap-1.5 font-body text-xs ${connected ? "text-green-400" : "text-red-400"}`}>
            {connected ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            {connected ? "Live" : "Disconnected"}
          </div>
          <a href="/banquet-events" className="font-body text-xs text-white/40 hover:text-white/80 transition-colors">
            Banquet Events →
          </a>
          <a href="/kitchen" className="font-body text-xs text-white/40 hover:text-white/80 transition-colors">
            Full Dashboard →
          </a>
          <a href="/admin" className="font-body text-xs text-white/40 hover:text-white/80 transition-colors">
            Admin →
          </a>
        </div>
      </div>

      {/* KDS Grid */}
      <div className="flex-1 p-4 overflow-x-auto">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="w-10 h-10 border-4 border-white/10 border-t-primary rounded-full animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4 h-full min-w-[820px] md:min-w-0">
            {KDS_STATUSES.map(status => (
              <LaneColumn
                key={status}
                status={status}
                orders={grouped[status] || []}
                onAdvance={handleAdvance}
                onRecall={handleRecall}
                onCancel={setCancelTarget}
              />
            ))}
          </div>
        )}
      </div>

      <KdsCancelOrderDialog
        order={cancelTarget}
        saving={cancelling}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelOrder}
      />
    </div>
  );
}