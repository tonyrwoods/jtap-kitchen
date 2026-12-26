import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Send, CalendarClock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import SocialImagePicker from "./SocialImagePicker";
import PlatformPicker from "./PlatformPicker";
import CaptionField, { captionProblems } from "./CaptionField";
import ConfirmPostDialog from "./ConfirmPostDialog";

const EMPTY = { title: "", image_url: "", caption_instagram: "", caption_facebook: "", caption_linkedin: "", targets: ["instagram", "facebook"] };

function ratioWarning(r) {
  if (!r) return "";
  if (r < 0.8 || r > 1.91) return "Instagram feed posts must be between 4:5 (portrait) and 1.91:1 (landscape). Instagram may refuse this image.";
  return "";
}

export default function SocialPostComposer({ onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [ratio, setRatio] = useState(null);
  const [when, setWhen] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const check = (mode) => {
    const problems = [...captionProblems(form)];
    if (!form.image_url) problems.unshift("Upload an image first");
    if (form.targets.length === 0) problems.unshift("Choose at least one platform");
    if (mode === "schedule" && (!when || new Date(when) <= new Date())) problems.push("Pick a future date and time");
    if (problems.length) return toast.error(problems[0]);
    setConfirm(mode);
  };

  const submit = async () => {
    const mode = confirm;
    setConfirm(null);
    setBusy(true);
    try {
      const me = await base44.auth.me();
      const record = await base44.entities.SocialPost.create({
        ...form,
        status: mode === "schedule" ? "scheduled" : "draft",
        scheduled_at: mode === "schedule" ? new Date(when).toISOString() : undefined,
        posted_by_email: me?.email,
      });
      if (mode === "schedule") {
        toast.success("Scheduled. You'll get an email when it posts.");
      } else {
        const res = await base44.functions.invoke("publishSocialPost", { post_id: record.id });
        const s = res.data?.status;
        if (s === "posted") toast.success("Posted!");
        else toast.error(s === "partial" ? "Posted to some platforms. See the history below." : "Posting failed. See the history below.");
      }
      setForm(EMPTY); setRatio(null); setWhen("");
      onSaved();
    } catch (e) {
      toast.error("Could not post: " + (e.response?.data?.error || e.message || "unknown error"));
      onSaved();
    }
    setBusy(false);
  };

  const whenLabel = when ? new Date(when).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "";

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="sp-title" className="font-body text-sm font-semibold">Internal name (only you see this)</label>
            <Input id="sp-title" value={form.title} onChange={(e) => set("title")(e.target.value)} placeholder="e.g. Lamb Medallions launch" />
          </div>
          <SocialImagePicker imageUrl={form.image_url} ratioWarning={ratioWarning(ratio)} onUploaded={set("image_url")} onRatio={setRatio} />
          <PlatformPicker value={form.targets} onChange={set("targets")} disabled={busy} />
        </div>
        <div className="space-y-4">
          <CaptionField id="sp-ig" label="Instagram caption" value={form.caption_instagram} onChange={set("caption_instagram")} max={2200} maxTags={30} />
          <CaptionField id="sp-fb" label="Facebook caption" value={form.caption_facebook} onChange={set("caption_facebook")} max={5000}
            action={<button type="button" onClick={() => set("caption_facebook")(form.caption_instagram)} className="font-body text-xs text-primary hover:underline">Copy from Instagram</button>} />
          {form.targets.includes("linkedin") && (
            <CaptionField id="sp-li" label="LinkedIn caption" value={form.caption_linkedin} onChange={set("caption_linkedin")} max={3000}
              action={<button type="button" onClick={() => set("caption_linkedin")(form.caption_facebook)} className="font-body text-xs text-primary hover:underline">Copy from Facebook</button>} />
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
        <button type="button" onClick={() => check("now")} disabled={busy} className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-primary text-primary-foreground rounded-lg font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {busy ? "Working… (up to a minute)" : "Post now"}
        </button>
        <div className="space-y-1">
          <label htmlFor="sp-when" className="font-body text-xs text-muted-foreground block">Or schedule (your local time)</label>
          <Input id="sp-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="w-56" />
        </div>
        <button type="button" onClick={() => check("schedule")} disabled={busy || !when} className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] border border-border rounded-lg font-body text-sm font-semibold hover:bg-muted disabled:opacity-50">
          <CalendarClock className="w-4 h-4" /> Schedule
        </button>
      </div>

      <ConfirmPostDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)} mode={confirm} when={whenLabel}
        targets={form.targets} caption={form.caption_instagram || form.caption_facebook} onConfirm={submit} />
    </div>
  );
}
