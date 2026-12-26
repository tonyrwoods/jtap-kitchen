import { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { toast } from "sonner";
import SocialPostComposer from "./SocialPostComposer";
import SocialPostRow from "./SocialPostRow";

const PAGE = 20;

export default function SocialPostsTab() {
  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async (next) => {
    const page = await base44.entities.SocialPost.list({ sort: "-created_date", limit: PAGE, ...(next ? { cursor: next } : {}) });
    const items = Array.isArray(page) ? page : page.items || [];
    setPosts((cur) => (next ? [...cur, ...items] : items));
    setCursor(page.has_more ? page.next_cursor : null);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const retry = async (post) => {
    setBusyId(post.id);
    try {
      const res = await base44.functions.invoke("publishSocialPost", { post_id: post.id });
      if (res.data?.status === "posted") toast.success("Posted!");
      else toast.error("Some platforms still failed. See the details.");
    } catch (e) {
      toast.error("Retry failed: " + (e.response?.data?.error || e.message));
    }
    setBusyId(null);
    load();
  };

  const cancel = async (post) => {
    await base44.entities.SocialPost.update(post.id, { status: "cancelled" });
    toast.success("Scheduled post cancelled");
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-xl font-semibold">Social Posts</h2>
        <p className="font-body text-sm text-muted-foreground">Post an image to JTAP Kitchen's Instagram and Facebook (and LinkedIn, text only) now or on a schedule. Stories, TikTok and X are posted by hand: use the Image and Caption buttons below.</p>
      </div>
      <SocialPostComposer onSaved={() => load()} />
      <section className="bg-card border border-border rounded-2xl">
        <h3 className="font-body text-sm font-semibold px-4 pt-4">History</h3>
        {loading ? (
          <p className="font-body text-sm text-muted-foreground p-4">Loading…</p>
        ) : posts.length === 0 ? (
          <p className="font-body text-sm text-muted-foreground p-4">No social posts yet.</p>
        ) : (
          <ul>{posts.map((p) => <SocialPostRow key={p.id} post={p} busy={busyId === p.id} onRetry={retry} onCancel={cancel} />)}</ul>
        )}
        {cursor && (
          <div className="p-4 pt-0"><button onClick={() => load(cursor)} className="font-body text-sm text-primary hover:underline">Load more</button></div>
        )}
      </section>
    </div>
  );
}
