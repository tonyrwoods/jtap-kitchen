import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { secrets } from 'base44:runtime';
import { postToInstagram, postToFacebook, postToLinkedIn } from '../../shared/socialPublish.js';

// Triggered by the "Auto-Post Promotion to Social" workflow when an
// EventPromotion is created (the workflow runs as the creating admin), and
// also invoked manually from the admin Promotions tab. Entity/connector
// access uses the service role.
//
// Auth: requires a logged-in admin. Blocks unauthenticated callers from
// triggering social posts.

function formatDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

function formatTime(time) {
  if (!time) return '';
  const [h, m] = time.split(':');
  const hour = parseInt(h);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const display = hour > 12 ? hour - 12 : (hour === 0 ? 12 : hour);
  return `${display}:${m} ${ampm}`;
}

function defaultCaptionBody(promo, appUrl) {
  const lines = [promo.title];
  if (promo.subtitle) lines.push(promo.subtitle);
  const when = [formatDate(promo.date), promo.time ? formatTime(promo.time) + (promo.end_time ? '–' + formatTime(promo.end_time) : '') : ''].filter(Boolean).join(' at ');
  if (when) lines.push(`📅 ${when}`);
  if (promo.location_label) lines.push(`📍 ${promo.location_label}`);
  if (promo.price_per_guest > 0) {
    lines.push(`🎟️ $${Number(promo.price_per_guest).toFixed(0)}/guest${promo.default_discount_amount > 0 ? ` (loyalty members save $${Number(promo.default_discount_amount).toFixed(0)})` : ''}`);
  } else {
    lines.push('🎟️ Complimentary admission');
  }
  if (promo.description) lines.push(promo.description.slice(0, 220));
  if (promo.rsvp_deadline) lines.push(`RSVP by ${formatDate(promo.rsvp_deadline)}`);
  if (promo.share_slug) lines.push(`\nReserve your spot: ${appUrl}/event-announce/${promo.share_slug}`);
  return lines.join('\n');
}

function applyTemplate(template, promo, appUrl) {
  const link = promo.share_slug ? `${appUrl}/event-announce/${promo.share_slug}` : '';
  const vals = {
    title: promo.title || '',
    subtitle: promo.subtitle || '',
    description: (promo.description || '').slice(0, 220),
    date: formatDate(promo.date),
    time: promo.time ? formatTime(promo.time) : '',
    endtime: promo.end_time ? formatTime(promo.end_time) : '',
    location: promo.location_label || '',
    price: promo.price_per_guest > 0 ? `$${Number(promo.price_per_guest).toFixed(0)}/guest` : 'Complimentary',
    discount: promo.default_discount_amount > 0 ? `$${Number(promo.default_discount_amount).toFixed(0)} off` : '',
    rsvp_deadline: formatDate(promo.rsvp_deadline),
    link,
  };
  let out = template;
  for (const [k, v] of Object.entries(vals)) {
    out = out.split(`{${k}}`).join(v);
  }
  return out;
}

function hashtagString(str) {
  if (!str) return '';
  return str.split(',').map((s) => s.trim()).filter(Boolean).map((t) => '#' + t.replace(/^#/, '')).join(' ');
}

// TikTok drafts only: the media lands in the connected account's TikTok inbox
// and a person finishes and publishes it in the TikTok app.
const TIKTOK_API = 'https://open.tiktokapis.com/v2/post/publish';
const TIKTOK_MAX_VIDEO_BYTES = 40 * 1024 * 1024;

async function tiktokInit(accessToken, path, payload) {
  const res = await fetch(`${TIKTOK_API}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || (json.error && json.error.code && json.error.code !== 'ok') || !json.data?.publish_id) {
    const code = json.error?.code || `HTTP ${res.status}`;
    throw new Error(`${code}${json.error?.message ? ': ' + json.error.message : ''}`);
  }
  return json.data;
}

async function sendTikTokDraft(accessToken, promo, caption) {
  if (promo.promo_video_url) {
    if (!promo.promo_video_url.startsWith('https://')) throw new Error('Promo video URL must be https');
    const videoRes = await fetch(promo.promo_video_url, { signal: AbortSignal.timeout(60000) });
    if (!videoRes.ok) throw new Error(`Could not read the promo video (HTTP ${videoRes.status})`);
    if (Number(videoRes.headers.get('content-length') || 0) > TIKTOK_MAX_VIDEO_BYTES) throw new Error('Promo video is larger than 40 MB');
    const video = await videoRes.arrayBuffer();
    const size = video.byteLength;
    if (!size) throw new Error('Promo video is empty');
    if (size > TIKTOK_MAX_VIDEO_BYTES) throw new Error('Promo video is larger than 40 MB');

    const data = await tiktokInit(accessToken, '/inbox/video/init/', {
      source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 },
    });
    const putRes = await fetch(data.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes 0-${size - 1}/${size}` },
      body: video,
      signal: AbortSignal.timeout(120000),
    });
    if (!putRes.ok) throw new Error(`TikTok video upload failed (HTTP ${putRes.status})`);
    return data.publish_id;
  }

  if (!promo.banner_image_url) throw new Error('Add a promo video or banner image first');
  try {
    const data = await tiktokInit(accessToken, '/content/init/', {
      post_mode: 'MEDIA_UPLOAD',
      media_type: 'PHOTO',
      post_info: { title: Array.from(promo.title || '').slice(0, 80).join(''), description: Array.from(caption).slice(0, 2000).join('') },
      source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: [promo.banner_image_url] },
    });
    return data.publish_id;
  } catch (e) {
    throw new Error(`TikTok did not accept the banner image (${e.message}). Add a promo video to this promotion and try again.`);
  }
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));

    // Require a logged-in admin (the workflow runs as the creating admin, and
    // manual calls come from the admin Promotions tab).
    const user = await base44.auth.me().catch(() => null);
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { promotion_id, platforms: payloadPlatforms, preview } = body;
    if (!promotion_id) return Response.json({ error: 'promotion_id is required' }, { status: 400 });

    const promos = await base44.asServiceRole.entities.EventPromotion.filter({ id: promotion_id });
    const promo = promos[0];
    if (!promo) return Response.json({ error: 'Promotion not found' }, { status: 404 });
    if (promo.is_active === false && !preview) return Response.json({ skipped: true, reason: 'inactive promotion' });

    const settingsRows = await base44.asServiceRole.entities.AppSettings.list();
    const s = (settingsRows && settingsRows[0]) || {};
    const platforms = (Array.isArray(payloadPlatforms) && payloadPlatforms.length)
      ? payloadPlatforms
      : (s.social_default_platforms || ['instagram', 'linkedin']);
    const hashtags = s.social_hashtags || 'jtapkitchen, memphis';
    const template = s.social_caption_template || '';
    const appUrl = secrets.get('APP_URL') || 'https://jtapkitchen.base44.app';

    const captionBody = template ? applyTemplate(template, promo, appUrl) : defaultCaptionBody(promo, appUrl);
    const tags = hashtagString(hashtags);
    const caption = "🍽️✨ THE MENU IS HERE! ✨🍽️\n\nRing in 2027 at JTAP Kitchen with a 4-course dinner by Chef Antonio:\n\n1️⃣ Chef-curated seafood bisque\n2️⃣ Side salad\n3️⃣ Creole Catfish: blackened catfish over rice with Creole crawfish sauce, sautéed spinach, portabella mushrooms and garlic\n4️⃣ Crème brûlée cheesecake\n🎁 Plus a special surprise!\n\n🎟️ $100 per person, with live music & DJ, champagne toast and party favors. Additional drinks available for purchase.\n📅 Thursday, December 31 | 7 PM – 1 AM\n\nRSVP and pay by Tuesday, December 29:\n👉 https://jtapkitchen.com/event-announce/jtap-kitchens-new-years-eve-party-ring-in-2027-2955ss\n\nMenu contains fish and shellfish. Please list any allergies or dietary needs when you RSVP.\nRefundable until Monday, Dec 28 at 4 PM.\n📍 3397 Summer Ave, Memphis | 📞 901-213-8085";
    // One-off: never run twice.
    if ((promo.last_social_post || '').startsWith('NYE menu')) return Response.json({ skipped: true });
    await base44.asServiceRole.entities.EventPromotion.update(promotion_id, { last_social_post: 'NYE menu: posting' });

    // Preview: return the text only. Nothing is posted.
    if (preview) {
      const link = promo.share_slug ? `${appUrl}/event-announce/${promo.share_slug}` : '';
      return Response.json({ caption, caption_body: captionBody, link });
    }

    const results = {};

    if (platforms.includes('instagram')) {
      try {
        if (!promo.banner_image_url) throw new Error('Promotion has no banner image (Instagram requires one)');
        const { accessToken } = await base44.asServiceRole.connectors.getConnection('instagram');
        const postId = await postToInstagram(accessToken, promo.banner_image_url, caption);
        results.instagram = { success: true, post_id: postId };
      } catch (e) {
        console.error('Instagram post error:', e.message);
        results.instagram = { success: false, error: e.message };
      }
    }

    if (platforms.includes('facebook')) {
      try {
        const { accessToken } = await base44.asServiceRole.connectors.getConnection('facebook_pages');
        const postId = await postToFacebook(accessToken, promo.banner_image_url, caption);
        results.facebook = { success: true, post_id: postId };
      } catch (e) {
        console.error('Facebook post error:', e.message);
        results.facebook = { success: false, error: e.message };
      }
    }

    if (platforms.includes('linkedin')) {
      try {
        const { accessToken } = await base44.asServiceRole.connectors.getConnection('linkedin');
        const postId = await postToLinkedIn(accessToken, caption);
        results.linkedin = { success: true, post_id: postId };
      } catch (e) {
        console.error('LinkedIn post error:', e.message);
        results.linkedin = { success: false, error: e.message };
      }
    }

    if (platforms.includes('tiktok')) {
      try {
        const { accessToken } = await base44.asServiceRole.connectors.getConnection('tiktok');
        const publishId = await sendTikTokDraft(accessToken, promo, caption);
        results.tiktok = { success: true, draft: true, post_id: publishId };
      } catch (e) {
        console.error('TikTok draft error:', e.message);
        results.tiktok = { success: false, error: e.message };
      }
    }

    // Persist a compact audit trail of this post attempt on the promotion, so
    // automated-workflow failures (which no admin watches live) are visible in
    // the Promotions tab instead of vanishing with a toast.
    let summary = '';
    try {
      const parts = Object.entries(results).map(
        ([p, info]) => `${p}: ${info.success ? (info.draft ? 'draft sent to TikTok inbox' : 'posted') : 'failed (' + (info.error || 'unknown') + ')'}`
      );
      summary = 'NYE menu: ' + (parts.length ? parts.join(' · ') : 'no platforms configured') + ` @ ${new Date().toISOString()}`;
      await base44.asServiceRole.entities.EventPromotion.update(promotion_id, { last_social_post: summary });
    } catch (e) {
      console.warn('Failed to persist last_social_post:', e.message);
    }

    return Response.json({ success: true, results, summary });
  } catch (error) {
    console.error('postPromotionToSocial error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}