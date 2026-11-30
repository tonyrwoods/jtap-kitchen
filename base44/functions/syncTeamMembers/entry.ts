import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';

// Receives the Team Member roster pushed by JTAP Ledger (app-to-app call) and
// upserts it into the Team Member list by name. Anyone can reach a function URL,
// so nothing is written until the shared key matches. Writes run with the
// service role, which is why the Ledger needs this endpoint instead of direct
// entity writes (entity writes are admin-only and return 403 for the Ledger key).

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function sharedKey() {
  try {
    return String(
      secrets.get('staffRosterWebhook') ||
      secrets.get('syncStaffFromJtapKitchen') ||
      secrets.get('JTAP_KITCHEN_API_KEY') ||
      ''
    ).trim();
  } catch {
    return '';
  }
}

async function listAllTeamMembers(service) {
  const all = [];
  let cursor = null;
  do {
    const page = await service.list(cursor ? { limit: 500, cursor } : { limit: 500 });
    all.push(...(page?.items || []));
    cursor = page?.has_more ? page.next_cursor : null;
  } while (cursor);
  return all;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));

    const expected = sharedKey();
    const provided = String(body?.secret || req.headers.get('x-api-key') || '').trim();
    let authorized = Boolean(expected) && safeEqual(provided, expected);
    if (!authorized) {
      const user = await base44.auth.me().catch(() => null);
      authorized = user?.role === 'admin';
    }
    if (!authorized) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const items = Array.isArray(body?.items)
      ? body.items
      : Array.isArray(body?.team_members)
        ? body.team_members
        : body?.item
          ? [body.item]
          : [];

    if (!items.length) {
      return Response.json({ success: true, received: 0, created: 0, updated: 0, skipped: 0 });
    }

    const service = base44.asServiceRole.entities.TeamMember;
    const existing = await listAllTeamMembers(service);

    const byName = new Map();
    for (const member of existing) {
      const name = String(member.name || '').trim().toLowerCase();
      if (name) byName.set(name, member);
    }

    const creates = [];
    const updates = [];
    const seen = new Set();
    let skipped = 0;

    for (const raw of items) {
      const name = String(raw?.name || raw?.full_name || '').trim();
      if (!name) {
        skipped += 1;
        continue;
      }
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const patch = { name };
      const role = String(raw?.role || raw?.title || '').trim();
      if (role) patch.role = role;
      const bio = String(raw?.bio || '').trim();
      if (bio) patch.bio = bio;
      const photo = String(raw?.photo_url || '').trim();
      if (photo) patch.photo_url = photo;
      const order = Number(raw?.sort_order);
      if (Number.isFinite(order)) patch.sort_order = order;
      if (typeof raw?.is_active === 'boolean') patch.is_active = raw.is_active;

      const match = byName.get(key);
      if (match) {
        updates.push({ id: match.id, ...patch });
      } else if (patch.role) {
        creates.push(patch);
      } else {
        skipped += 1;
      }
    }

    const created = creates.length ? await service.bulkCreate(creates) : [];
    const updated = updates.length ? await service.bulkUpdate(updates) : [];

    return Response.json({
      success: true,
      received: items.length,
      created: Array.isArray(created) ? created.length : creates.length,
      updated: Array.isArray(updated) ? updated.length : updates.length,
      skipped,
    });
  } catch (error) {
    console.error('syncTeamMembers failed:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
}