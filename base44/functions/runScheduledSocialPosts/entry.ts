import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { publishSocialPostById, summaryEmailHtml } from '../../shared/publishSocialPostById.js';
import { notifyAdmins } from '../../shared/notifyAdmins.js';

// Scheduled job (every 5 minutes): publishes SocialPosts whose scheduled time
// has passed. Each post is claimed (status -> publishing) before posting, so
// overlapping runs cannot publish the same post twice.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user || user.role !== 'admin') return Response.json({ error: 'Admin access required' }, { status: 403 });

    const now = new Date().toISOString();
    const page = await base44.asServiceRole.entities.SocialPost.filter(
      { status: 'scheduled', scheduled_at: { $lte: now } },
      { sort: 'scheduled_at', limit: 10 }
    );
    const due = Array.isArray(page) ? page : (page.items || []);

    const processed = [];
    for (const p of due) {
      try {
        const out = await publishSocialPostById(base44, p.id, p.posted_by_email);
        if (out.skipped || out.notFound) {
          processed.push({ id: p.id, skipped: true });
          continue;
        }
        processed.push({ id: p.id, status: out.status });
        await notifyAdmins(base44, {
          subject: `Scheduled social post: ${out.status}`,
          body: summaryEmailHtml(out.post, out.results, out.status),
        });
      } catch (e) {
        console.error(`Scheduled SocialPost ${p.id} crashed:`, e.message);
        await base44.asServiceRole.entities.SocialPost.update(p.id, { status: 'failed' }).catch(() => {});
        processed.push({ id: p.id, error: e.message });
      }
    }
    return Response.json({ success: true, processed });
  } catch (error) {
    console.error('runScheduledSocialPosts error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}
