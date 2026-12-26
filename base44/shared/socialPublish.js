// Shared publishing helpers for JTAP Kitchen's own social accounts.
// Used by postPromotionToSocial (event promotions) and publishSocialPost
// (the admin Social Posts tab). Each helper throws on failure.

export async function postToInstagram(accessToken, imageUrl, caption) {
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

export async function postToFacebook(userAccessToken, imageUrl, message) {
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

export async function postToLinkedIn(accessToken, text) {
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

// Best-effort permalink for a published Instagram media id. Returns '' on failure.
export async function getInstagramPermalink(accessToken, mediaId) {
  try {
    const res = await fetch(`https://graph.instagram.com/v25.0/${mediaId}?fields=permalink&access_token=${accessToken}`, { signal: AbortSignal.timeout(10000) });
    const j = await res.json();
    return j.permalink || '';
  } catch (_) {
    return '';
  }
}

// Returns true only when Instagram clearly reports the daily API publishing
// quota as used up. Any other answer (or an error) returns false so a quota
// lookup problem never blocks a post on its own.
export async function instagramQuotaReached(accessToken) {
  try {
    const meRes = await fetch(`https://graph.instagram.com/me?fields=id&access_token=${accessToken}`, { signal: AbortSignal.timeout(10000) });
    const me = await meRes.json();
    if (!me.id) return false;
    const res = await fetch(`https://graph.instagram.com/v25.0/${me.id}/content_publishing_limit?fields=quota_usage,config&access_token=${accessToken}`, { signal: AbortSignal.timeout(10000) });
    const j = await res.json();
    const row = (j.data || [])[0];
    const used = Number(row?.quota_usage);
    const total = Number(row?.config?.quota_total);
    return Number.isFinite(used) && Number.isFinite(total) && total > 0 && used >= total;
  } catch (_) {
    return false;
  }
}
