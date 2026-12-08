import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { AlertTriangle, ArrowRight } from "lucide-react";

export default function PaymentAttentionBanner({ onOpen }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    base44.entities.PaymentEventLog.count({ status: "Needs Attention" })
      .then(setCount)
      .catch(() => setCount(0));
  }, []);

  if (!count) return null;

  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-body text-sm font-semibold text-red-900">
            {count} payment {count === 1 ? "needs" : "need"} attention
          </p>
          <p className="font-body text-xs text-red-800 mt-0.5">
            A payment may have been taken without the booking being updated.
          </p>
        </div>
      </div>
      <button
        onClick={onOpen}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-600 text-white font-body text-sm font-medium hover:bg-red-700 transition-colors shrink-0"
      >
        Review <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}