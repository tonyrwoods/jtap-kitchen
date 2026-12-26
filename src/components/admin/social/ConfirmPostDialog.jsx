import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SOCIAL_PLATFORMS } from "./PlatformPicker";

export default function ConfirmPostDialog({ open, onOpenChange, mode, when, targets, caption, onConfirm }) {
  const names = SOCIAL_PLATFORMS.filter((p) => targets.includes(p.id)).map((p) => p.label).join(", ");
  const preview = Array.from(caption || "").slice(0, 160).join("");
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{mode === "schedule" ? "Schedule this post?" : "Post this now?"}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 font-body text-sm">
              <p><strong>Platforms:</strong> {names}</p>
              {mode === "schedule" && <p><strong>When:</strong> {when}</p>}
              <p className="bg-muted rounded-lg p-3 whitespace-pre-wrap break-words">{preview}{Array.from(caption || "").length > 160 ? "…" : ""}</p>
              {mode !== "schedule" && <p>This goes live on your public accounts right away.</p>}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{mode === "schedule" ? "Schedule" : "Post now"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
