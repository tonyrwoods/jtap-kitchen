import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// Auto-logged by the "Log Changelog on Publish" workflow each time the app
// is published from the builder. Creates a ChangelogEntry with source=Auto.
//
// The publish workflow calls this as its creator, an admin, so an admin session
// is required. Without it a stranger could forge "app published" entries. The
// per-day dedupe guard still applies on top.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    let user;
    try { user = await base44.auth.me(); } catch (_) { user = null; }
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }
    const body = await req.json().catch(() => ({}));
    const occurred_at = body.occurred_at || new Date().toISOString();
    const visibility = body.visibility || 'unknown';
    const is_first_publish = body.is_first_publish === true;
    const dateStr = occurred_at.split('T')[0];

    // Dedupe: only one auto changelog entry per day.
    const existing = await base44.asServiceRole.entities.ChangelogEntry.filter({
      source: 'Auto',
      entry_date: dateStr,
    });
    if (existing && existing.length > 0) {
      return Response.json({ skipped: true, reason: 'already logged for this date' });
    }

    const title = is_first_publish
      ? 'App launched (first publish)'
      : 'App published — new version live';

    await base44.asServiceRole.entities.ChangelogEntry.create({
      title,
      category: 'Feature',
      area: 'Infrastructure',
      source: 'Auto',
      summary: `Published ${visibility} on ${dateStr}.`,
      details:
        'Auto-logged by the "Log Changelog on Publish" workflow each time the app is published from the builder. Add a descriptive manual entry for the specific changes included in this release.',
      entry_date: dateStr,
      // Kept for admins only; guests should not see publish logs on What's New.
      is_published: false,
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error('logChangelogOnPublish error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}