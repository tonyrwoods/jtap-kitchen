import { ExternalLink, RotateCcw, XCircle, Download, Copy } from "lucide-react";
import { toast } from "sonner";
import { SOCIAL_PLATFORMS } from "./PlatformPicker";

const BADGE = {
  draft: "bg-muted text-muted-foreground",
  scheduled: "bg-blue-100 text-blue-800",
  publishing: "bg-yellow-100 text-yellow-800",
  posted: "bg-green-100 text-green-800",
  partial: "bg-yellow-100 text-yellow-800",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-muted text-muted-foreground",
};

const label = (id) => SOCIAL_PLATFORMS.find((p) => p.id === id)?.label || id;
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "");

export default function SocialPostRow({ post, busy, onRetry, onCancel }) {
  const results = post.results || [];
  const stuck = post.status === "publishing" && post.last_attempt_at && Date.now() - new Date(post.last_attempt_at).getTime() > 10 * 60 * 1000;
  const failed = stuck || results.some((r) => r.status === "failed") || (post.status === "draft" && results.length === 0);
  const firstLine = post.title || (post.caption_instagram || post.caption_facebook || "").split("\n")[0];
  const copy = async () => {
    try { await navigator.clipboard.writeText(post.caption_instagram || post.caption_facebook || ""); toast.success("Caption copied"); }
    catch { toast.error("Could not copy"); }
  };

  return (
    <li className="flex gap-4 p-4 border-b border-border last:border-0">
      {post.image_url && <img src={post.image_url} alt="" className="w-16 h-20 object-cover rounded-md shrink-0" />}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-body text-sm font-semibold truncate max-w-[22rem]">{firstLine || "Untitled post"}</span>
          <span className={`px-2 py-0.5 rounded-full font-body text-xs font-medium ${BADGE[post.status] || BADGE.draft}`}>{post.status}</span>
        </div>
        <p className="font-body text-xs text-muted-foreground">
          {post.status === "scheduled" ? `Scheduled for ${fmt(post.scheduled_at)}` : fmt(post.last_attempt_at || post.created_date)}
          {" · "}{(post.targets || []).map(label).join(", ")}
        </p>
        {results.length > 0 && (
          <ul className="font-body text-xs space-y-0.5">
            {results.map((r) => (
              <li key={r.platform} className={r.status === "posted" ? "text-green-700" : "text-destructive"}>
                <span className="font-medium">{label(r.platform)}:</span>{" "}
                {r.status === "posted"
                  ? (r.permalink ? <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1">View post <ExternalLink className="w-3 h-3" /></a> : "Posted")
                  : r.error_message}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {failed && post.status !== "scheduled" && post.status !== "cancelled" && (
            <button onClick={() => onRetry(post)} disabled={busy} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-border rounded-md font-body text-xs hover:bg-muted disabled:opacity-50"><RotateCcw className="w-3.5 h-3.5" /> {busy ? "Posting…" : "Retry"}</button>
          )}
          {post.status === "scheduled" && (
            <button onClick={() => onCancel(post)} disabled={busy} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-border rounded-md font-body text-xs hover:bg-muted disabled:opacity-50"><XCircle className="w-3.5 h-3.5" /> Cancel</button>
          )}
          <a href={post.image_url} download target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-border rounded-md font-body text-xs hover:bg-muted"><Download className="w-3.5 h-3.5" /> Image</a>
          <button onClick={copy} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-border rounded-md font-body text-xs hover:bg-muted"><Copy className="w-3.5 h-3.5" /> Caption</button>
        </div>
      </div>
    </li>
  );
}
