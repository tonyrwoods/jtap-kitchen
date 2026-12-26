import { Textarea } from "@/components/ui/textarea";

const countHashtags = (s) => (s.match(/#[\p{L}\p{N}_]+/gu) || []).length;

export default function CaptionField({ id, label, value, onChange, max, maxTags, action }) {
  const len = Array.from(value || "").length;
  const tags = maxTags ? countHashtags(value || "") : 0;
  const over = len > max || (maxTags && tags > maxTags);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="font-body text-sm font-semibold">{label}</label>
        {action}
      </div>
      <Textarea id={id} rows={7} value={value} onChange={(e) => onChange(e.target.value)} className="font-body text-sm" />
      <p className={`font-body text-xs ${over ? "text-destructive" : "text-muted-foreground"}`}>
        {len} / {max} characters{maxTags ? ` · ${tags} / ${maxTags} hashtags` : ""}
      </p>
    </div>
  );
}

export function captionProblems({ caption_instagram, caption_facebook, caption_linkedin, targets }) {
  const p = [];
  if (targets.includes("instagram")) {
    if (!caption_instagram.trim()) p.push("Instagram caption is empty");
    if (Array.from(caption_instagram).length > 2200) p.push("Instagram caption is over 2,200 characters");
    if (countHashtags(caption_instagram) > 30) p.push("Instagram allows at most 30 hashtags");
  }
  if (targets.includes("facebook") && !(caption_facebook.trim() || caption_instagram.trim())) p.push("Facebook caption is empty");
  if (targets.includes("linkedin") && !(caption_linkedin.trim() || caption_facebook.trim())) p.push("LinkedIn caption is empty");
  if (Array.from(caption_linkedin).length > 3000) p.push("LinkedIn caption is over 3,000 characters");
  return p;
}
