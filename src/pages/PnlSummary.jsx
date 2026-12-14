import StaffGate from "@/components/StaffGate";
import PnlSummaryTab from "@/components/admin/PnlSummaryTab";

export default function PnlSummary() {
  return (
    <StaffGate>
      <div className="min-h-screen bg-background">
        <div className="max-w-6xl mx-auto px-4 py-8">
          <PnlSummaryTab />
        </div>
      </div>
    </StaffGate>
  );
}