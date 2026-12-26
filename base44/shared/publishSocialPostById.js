import { postToInstagram, postToFacebook, postToLinkedIn, getInstagramPermalink, instagramQuotaReached } from './socialPublish.js';
import { esc as escapeHtml } from './escapeHtml.js';

const LABELS = { instagram: 'Instagram', facebook: 'Facebook', linkedin: 'LinkedIn' };

async function publishOne(base44, platform, post) {
  if (platform === 'instagram') {
    if (!post.image_url) throw new Error('Instagram needs an image');
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('instagram');
    if (await instagramQuotaReached(accessToken)) {
      throw new Error("Instagram's daily publishing limit is reached. Try again tomorrow.");
    }
    const id = await postToInstagram(accessToken, post.image_url, post.caption_instagram || '');
    return { platform_post_id: id, permalink: await getInstagramPermalink(accessToken, id) };
  }
  if (platform === 'facebook') {
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('facebook_pages');
    const id = await postToFacebook(accessToken, post.image_url, post.caption_facebook || post.caption_instagram || '');
    return { platform_post_id: id, permalink: id ? `https://www.facebook.com/${id}` : '' };
  }
  if (platform === 'linkedin') {
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('linkedin');
    const id = await postToLinkedIn(accessToken, post.caption_linkedin || post.caption_facebook || '');
    return { platform_post_id: id, permalink: '' };
  }
  throw new Error(`Unknown platform: ${platform}`);
}

// Publishes one SocialPost to each of its target platforms that has not
// already been posted. Never republishes a platform marked "posted", so a
// retry or a double click cannot create a duplicate post.
export async function publishSocialPostById(base44, postId, actorEmail) {
  const post = await base44.asServiceRole.entities.SocialPost.get(postId)
    .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
  if (!post) return { error: 'Post not found', notFound: true };
  if (post.status === 'cancelled') return { skipped: true, reason: 'cancelled' };

  const prior = Array.isArray(post.results) ? post.results : [];
  const done = new Set(prior.filter((r) => r.status === 'posted').map((r) => r.platform));
  const todo = (post.targets || []).filter((p) => !done.has(p));
  if (todo.length === 0) return { skipped: true, reason: 'already posted', status: post.status };

  await base44.asServiceRole.entities.SocialPost.update(postId, { status: 'publishing', last_attempt_at: new Date().toISOString() });

  const fresh = [];
  for (const platform of todo) {
    try {
      const r = await publishOne(base44, platform, post);
      fresh.push({ platform, status: 'posted', platform_post_id: String(r.platform_post_id || ''), permalink: r.permalink || '', error_message: '', posted_at: new Date().toISOString() });
    } catch (e) {
      console.error(`SocialPost ${postId} ${platform} failed:`, e.message);
      fresh.push({ platform, status: 'failed', platform_post_id: '', permalink: '', error_message: String(e.message || 'Unknown error').slice(0, 500), posted_at: '' });
    }
  }

  const byPlatform = new Map(prior.map((r) => [r.platform, r]));
  for (const r of fresh) byPlatform.set(r.platform, r);
  const results = (post.targets || []).map((p) => byPlatform.get(p)).filter(Boolean);
  const okCount = results.filter((r) => r.status === 'posted').length;
  const status = okCount === (post.targets || []).length ? 'posted' : okCount > 0 ? 'partial' : 'failed';

  await base44.asServiceRole.entities.SocialPost.update(postId, {
    status,
    results,
    posted_by_email: actorEmail || post.posted_by_email || '',
  });

  return { status, results, post };
}

export function summaryEmailHtml(post, results, status) {
  const rows = results.map((r) => {
    const name = LABELS[r.platform] || r.platform;
    if (r.status === 'posted') {
      return `<li><strong>${escapeHtml(name)}:</strong> posted${r.permalink ? ` — <a href="${escapeHtml(r.permalink)}">view post</a>` : ''}</li>`;
    }
    return `<li><strong>${escapeHtml(name)}:</strong> failed — ${escapeHtml(r.error_message || 'unknown error')}</li>`;
  }).join('');
  const title = escapeHtml(post.title || (post.caption_instagram || '').split('\n')[0].slice(0, 80) || 'Social post');
  return `<p>Social post <strong>${title}</strong> finished with status <strong>${escapeHtml(status)}</strong>.</p><ul>${rows}</ul><p>Open Admin → Marketing → Social Posts to retry anything that failed.</p>`;
}
