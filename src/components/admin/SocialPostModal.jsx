import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Share2, Copy, ExternalLink, Instagram, Facebook, Linkedin, Music2 } from "lucide-react";
import { toast } from "sonner";

const PLATFORMS = [
  { id: "facebook", label: "Facebook", icon: Facebook, note: "Posts right away" },
  { id: "instagram", label: "Instagram", icon: Instagram, note: "Posts right away" },
  { id: "linkedin", label: "LinkedIn", icon: Linkedin, note: "Posts right away" },
  { id: "tiktok", label: "TikTok", icon: Music2, note: "Sends a draft to finish in the TikTok app" },
];

// Nextdoor's share page accepts at most 3500 characters, counted after encoding.
const NEXTDOOR_MAX = 3500;

function nextdoorUrl(text, link) {
  const suffix = link ? `\n\n${link}` : "";
  const chars = Array.from(link ? text.split(link).join("").trim() : text);
  let body = chars.join("") + suffix;
  while (chars.length && encodeURIComponent(body).length > NEXTDOOR_MAX) {
    chars.splice(-20);
    body = chars.join("").trimEnd() + "…" + suffix;
  }
  return `https://nextdoor.com/sharekit/?source=jtapkitchen&body=${encodeURIComponent(body)}`;
}

export default function SocialPostModal({ promotion, onClose, onPosted }) {
  // Nothing is preselected, so reposting to a platform is always deliberate.
  const [chosen, setChosen] = useState([]);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState(false);
  const [posting, setPosting] = useState(false);
  const [results, setResults] = useState(null);

  useEffect(() => {
    base44.functions.invoke("postPromotionToSocial", { promotion_id: promotion.id, preview: true })
      .then((res) => setPreview(res.data))
      .catch(() => setPreviewError(true));
  }, [promotion.id]);

  const toggle = (id) => setChosen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(preview.caption);
      toast.success("Caption copied");
    } catch {
      toast.error("Could not copy the caption");
    }
  };

  const post = async () => {
    setPosting(true);
    setResults(null);
    try {
      const res = await base44.functions.invoke("postPromotionToSocial", { promotion_id: promotion.id, platforms: chosen });
      if (res.data?.skipped) {
        toast.error("This promotion is inactive. Turn it on before posting.");
      } else {
        const r = res.data?.results || {};
        setResults(r);
        // Leave only the failed platforms selected, so a retry can't duplicate a post.
        setChosen((cur) => cur.filter((id) => !r[id]?.success));
        if (res.data?.summary) onPosted(res.data.summary);
      }
    } catch (e) {
      toast.error("Social post failed: " + (e.message || "unknown error"));
    }
    setPosting(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center overflow-y-auto p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="social-post-title" className="bg-background rounded-2xl border border-border w-full max-w-xl my-8 shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h3 id="social-post-title" className="font-heading text-lg font-semibold">Post to Social</h3>
            <p className="font-body text-xs text-muted-foreground">{promotion.title}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 hover:bg-muted rounded-lg"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-5">
          <div className="space-y-2">
            <p className="font-body text-sm font-semibold">Choose where to post now</p>
            {PLATFORMS.map(({ id, label, icon: Icon, note }) => (
              <label key={id} className={`flex items-center gap-3 px-4 py-2.5 rounded-lg border cursor-pointer ${chosen.includes(id) ? "border-primary bg-primary/5" : "border-border hover:bg-muted"}`}>
                <input type="checkbox" className="w-4 h-4" checked={chosen.includes(id)} disabled={posting} onChange={() => toggle(id)} />
                <Icon className="w-4 h-4 shrink-0" />
                <span className="font-body text-sm font-medium">{label}</span>
                <span className="font-body text-xs text-muted-foreground ml-auto text-right">{note}</span>
              </label>
            ))}
            {chosen.includes("tiktok") && !promotion.promo_video_url && (
              <p className="font-body text-xs text-muted-foreground">No promo video on this promotion, so TikTok will be sent the banner image. If TikTok refuses it, add a video with Edit.</p>
            )}
          </div>

          {results && (
            <ul aria-live="polite" className="space-y-1 font-body text-sm">
              {Object.entries(results).map(([id, info]) => (
                <li key={id} className={info.success ? "text-green-700" : "text-destructive"}>
                  <span className="font-medium">{PLATFORMS.find((p) => p.id === id)?.label || id}:</span>{" "}
                  {info.success ? (info.draft ? "Draft sent. Open your TikTok inbox to finish it." : "Posted") : info.error || "Failed"}
                </li>
              ))}
            </ul>
          )}

          <button onClick={post} disabled={posting || chosen.length === 0} className="w-full py-2.5 bg-primary text-primary-foreground rounded-lg font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2">
            <Share2 className="w-4 h-4" /> {posting ? "Posting…" : "Post to selected"}
          </button>

          <div className="border-t border-border pt-4 space-y-3">
            <p className="font-body text-sm font-semibold">Caption and Nextdoor</p>
            {preview ? (
              <>
                <p className="font-body text-xs bg-muted rounded-lg p-3 max-h-40 overflow-y-auto whitespace-pre-wrap break-words">{preview.caption}</p>
                <div className="flex flex-wrap gap-2">
                  <button onClick={copyCaption} className="inline-flex items-center gap-1.5 px-3 py-2 border border-border rounded-lg font-body text-xs font-medium hover:bg-muted">
                    <Copy className="w-3.5 h-3.5" /> Copy caption
                  </button>
                  <a href={nextdoorUrl(preview.caption_body || "", preview.link)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 border border-border rounded-lg font-body text-xs font-medium hover:bg-muted">
                    <ExternalLink className="w-3.5 h-3.5" /> Share to Nextdoor
                  </a>
                </div>
                <p className="font-body text-xs text-muted-foreground">Nextdoor opens with the text filled in for you to review and post. TikTok video drafts arrive without a caption, so copy it first.</p>
              </>
            ) : (
              <p className="font-body text-xs text-muted-foreground">{previewError ? "The caption could not be loaded. Close this window and try again." : "Loading caption…"}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
