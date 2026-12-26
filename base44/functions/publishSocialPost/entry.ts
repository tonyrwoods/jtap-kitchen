import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { publishSocialPostById, summaryEmailHtml } from '../../shared/publishSocialPostById.js';
import { notifyAdmins } from '../../shared/notifyAdmins.js';

// Publishes one SocialPost now (admin "Post now" / "Retry" in the Social Posts tab).
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { post_id } = await req.json().catch(() => ({}));
    if (!post_id || typeof post_id !== 'string') return Response.json({ error: 'post_id is required' }, { status: 400 });

    const out = await publishSocialPostById(base44, post_id, user.email);
    if (out.notFound) return Response.json({ error: 'Post not found' }, { status: 404 });
    if (out.skipped) return Response.json(out);

    await notifyAdmins(base44, {
      subject: `Social post: ${out.status}`,
      body: summaryEmailHtml(out.post, out.results, out.status),
    });

    return Response.json({ status: out.status, results: out.results });
  } catch (error) {
    console.error('publishSocialPost error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}
