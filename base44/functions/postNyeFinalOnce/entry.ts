import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { secrets } from 'base44:runtime';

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

async function postToInstagram(accessToken, imageUrl, caption) {
  const meRes = await fetch(`https://graph.instagram.com/me?fields=id,username&access_token=${accessToken}`);
  const me = await meRes.json();
  if (!me.id) throw new Error(`Instagram auth failed: ${JSON.stringify(me.error || me)}`);
  const igId = me.id;

  const containerRes = await fetch(`https://graph.instagram.com/v25.0/${igId}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: imageUrl, caption, access_token: accessToken }),
  });
  const container = await containerRes.json();
  if (!container.id) throw new Error(`Instagram media container failed: ${JSON.stringify(container.error || container)}`);

  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const stRes = await fetch(`https://graph.instagram.com/v25.0/${container.id}?fields=status_code&access_token=${accessToken}`);
    const st = await stRes.json();
    if (st.status_code === 'FINISHED') break;
    if (st.status_code === 'ERROR') throw new Error('Instagram media processing failed');
    if (i === 19) throw new Error('Instagram media processing timed out');
  }

  const pubRes = await fetch(`https://graph.instagram.com/v25.0/${igId}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ creation_id: container.id, access_token: accessToken }),
  });
  const pub = await pubRes.json();
  if (!pub.id) throw new Error(`Instagram publish failed: ${JSON.stringify(pub.error || pub)}`);
  return pub.id;
}

// JTAP Kitchen Facebook Page — https://www.facebook.com/profile.php?id=61590816114855
// The Graph API uses a different ID for this Page than the profile.php URL does.
// The connected Facebook account must administer this Page for posting to work.
const JTAP_FACEBOOK_PAGE_ID = '1167504153111773';

async function postToFacebook(userAccessToken, imageUrl, message) {
  // Gather every Page the connected account can manage: directly-assigned
  // Pages (/me/accounts) PLUS Pages owned by or shared with a Meta Business
  // Manager (/me/businesses -> client_pages + owned_pages). A Page appears in
  // exactly one business list, so query both and merge, de-duplicating by id.
  // Without the business enumeration, Business-Manager-owned Pages (the common
  // "new Pages experience" case) are invisible and posting fails with "no
  // managed Pages" even though the account administers the Page.
  const pages = new Map();

  const accRes = await fetch(`https://graph.facebook.com/v25.0/me/accounts?fields=id,name,access_token&access_token=${userAccessToken}`);
  const acc = await accRes.json();
  for (const p of (acc.data || [])) {
    if (p && p.id) pages.set(p.id, { id: p.id, name: p.name, access_token: p.access_token, source: 'direct' });
  }

  try {
    const bizRes = await fetch(`https://graph.facebook.com/v25.0/me/businesses?fields=id,name&access_token=${userAccessToken}`);
    const biz = await bizRes.json();
    for (const b of (biz.data || [])) {
      for (const endpoint of ['client_pages', 'owned_pages']) {
        try {
          const r = await fetch(`https://graph.facebook.com/v25.0/${b.id}/${endpoint}?fields=id,name,access_token&access_token=${userAccessToken}`);
          const j = await r.json();
          for (const p of (j.data || [])) {
            if (p && p.id && !pages.has(p.id)) {
              pages.set(p.id, { id: p.id, name: p.name || b.name, access_token: p.access_token, source: `business:${b.name}` });
            }
          }
        } catch (e) {
          console.warn(`Facebook: failed to list ${endpoint} for business ${b.id}:`, e.message);
        }
      }
    }
  } catch (e) {
    console.warn('Facebook: /me/businesses lookup failed:', e.message);
  }

  if (pages.size === 0) {
    throw new Error('No Facebook Pages are managed by this account (direct or via Business Manager). Reconnect Facebook Pages and ensure the Page is assigned to the account, or select the Business during consent.');
  }

  // Prefer the configured Page ID. A "profile.php?id=…" Page ID is a personal
  // profile-style id the Graph API can't resolve with a Page token, so fall
  // back to the Page named "JTAP Kitchen" the connected account administers
  // instead of failing every post.
  let page = JTAP_FACEBOOK_PAGE_ID ? pages.get(JTAP_FACEBOOK_PAGE_ID) : null;
  if (!page) {
    page = Array.from(pages.values()).find(
      (p) => (p.name || '').trim().toLowerCase() === 'jtap kitchen'
    ) || null;
  }
  if (!page) {
    const available = Array.from(pages.values()).map((p) => `${p.name} (${p.id})`).join(', ');
    throw new Error(
      `No JTAP Kitchen Page is accessible from the connected Facebook account. Pages this account manages: ${available}`
    );
  }
  console.log(`Facebook: posting as Page ${page.name} (${page.id})`);
  const pageToken = page.access_token;

  let postRes;
  if (imageUrl) {
    postRes = await fetch(`https://graph.facebook.com/v25.0/${page.id}/photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: imageUrl, caption: message, access_token: pageToken }),
    });
  } else {
    postRes = await fetch(`https://graph.facebook.com/v25.0/${page.id}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, access_token: pageToken }),
    });
  }
  const post = await postRes.json();
  if (post.error) throw new Error(`Facebook post failed: ${post.error.message || JSON.stringify(post.error)}`);
  return post.id || post.post_id;
}

// JTAP Kitchen Company Page — https://www.linkedin.com/company/143568250
// The connected account must be an admin of this organization; the
// w_organization_social scope on the token authorizes posting on its behalf.
const JTAP_LINKEDIN_COMPANY_URN = 'urn:li:organization:143568250';

async function postToLinkedIn(accessToken, text) {
  const authorUrn = JTAP_LINKEDIN_COMPANY_URN;
  const postRes = await fetch('https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author: authorUrn,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: { text },
          shareMediaCategory: 'NONE',
        },
      },
      visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
    }),
  });
  const result = await postRes.json();
  if (!postRes.ok || !result.id) throw new Error(`LinkedIn post failed: ${JSON.stringify(result)}`);
  return result.id;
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
    const caption = "🥂✨ RING IN 2027 AT JTAP KITCHEN! ✨🥂\n\nThursday, December 31 | 7 PM – 1 AM\n\n🎟️ $100 per person includes:\n🍽️ Chef-curated dinner\n🎶 Live music & DJ\n🍾 Champagne toast\n🎊 Party favors & celebration\n\nAdditional drinks available for purchase. Casual dress.\n\nRSVP and pay online by December 29. Payment confirms your spot, and space is limited:\n👉 https://jtapkitchen.com/event-announce/jtap-kitchens-new-years-eve-party-ring-in-2027-2955ss\n\nRefundable until Monday, Dec 28 at 4 PM.\n📍 3397 Summer Ave, Memphis | 📞 901-213-8085";
    // One-off: never run twice.
    if ((promo.last_social_post || '').startsWith('NYE final')) return Response.json({ skipped: true });
    await base44.asServiceRole.entities.EventPromotion.update(promotion_id, { last_social_post: 'NYE final: posting' });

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
      summary = 'NYE final: ' + (parts.length ? parts.join(' · ') : 'no platforms configured') + ` @ ${new Date().toISOString()}`;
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