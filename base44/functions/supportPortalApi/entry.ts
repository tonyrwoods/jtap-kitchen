import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { enforceRateLimit, getClientIp } from '../../shared/rateLimit.js';
import { sendHolidayAutoReply } from '../../shared/holidaySeason.js';

// Public support portal API. Guests have no account, so the ticket number plus
// a long random access code is the credential for lookup and reply.
// Actions: submit, lookup, reply (public) and staff_update (admin only).

const CATEGORIES = ['bug', 'billing', 'account_access', 'how_to', 'feature_request', 'other'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const STATUSES = ['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'];

const CATEGORY_LABELS = {
  bug: 'Bug',
  billing: 'Billing',
  account_access: 'Account Access',
  how_to: 'How To',
  feature_request: 'Feature Request',
  other: 'Other',
};
const PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
const STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In Progress',
  waiting_on_customer: 'Waiting on Customer',
  resolved: 'Resolved',
  closed: 'Closed',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APP_URL = 'https://jtapkitchen.com';

const clean = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const lower = (value, max = 200) => clean(value, max).toLowerCase();

// Only the fields a guest is allowed to see. Never expose source_ip or the
// access code itself back through the public actions.
function publicTicket(ticket) {
  return {
    ticket_number: ticket.ticket_number,
    submitter_name: ticket.submitter_name,
    company_name: ticket.company_name || '',
    category: ticket.category,
    priority: ticket.priority,
    subject: ticket.subject,
    description: ticket.description || '',
    status: ticket.status,
    messages: Array.isArray(ticket.messages) ? ticket.messages : [],
    resolution_note: ticket.resolution_note || '',
    resolved_at: ticket.resolved_at || '',
    created_date: ticket.created_date,
    last_activity_at: ticket.last_activity_at || ticket.updated_date || ticket.created_date,
  };
}

async function generateTicketNumber(base44) {
  const year = new Date().getFullYear();
  const prefix = `SUP-${year}-`;
  let seq = 1;

  const page = await base44.asServiceRole.entities.SupportTicket.filter(
    { ticket_number: { $regex: `^${prefix}`, $options: 'i' } },
    { sort: '-ticket_number', limit: 1 },
  );
  const latest = (page.items || [])[0];
  if (latest?.ticket_number) {
    const parsed = parseInt(String(latest.ticket_number).slice(prefix.length), 10);
    if (Number.isFinite(parsed)) seq = parsed + 1;
  }

  // Skip any number already in use (for example a ticket created outside the portal).
  for (let i = 0; i < 25; i += 1) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const taken = await base44.asServiceRole.entities.SupportTicket.filter(
      { ticket_number: candidate },
      { limit: 1 },
    );
    if ((taken.items || []).length === 0) return candidate;
    seq += 1;
  }
  return `${prefix}${String(Date.now()).slice(-6)}`;
}

async function alertAdmins(base44, ticket, eventType, messageBody) {
  try {
    const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
    const isReply = eventType === 'reply';
    const variables = {
      headline: isReply
        ? `New reply on ${ticket.ticket_number}`
        : `New support ticket ${ticket.ticket_number}`,
      subheadline: isReply
        ? `${ticket.submitter_name} added a message to "${ticket.subject}".`
        : `${ticket.submitter_name} reported "${ticket.subject}".`,
      ticket_number: ticket.ticket_number,
      submitter_name: ticket.submitter_name,
      submitter_email: ticket.submitter_email,
      company_name: ticket.company_name || 'Not provided',
      subject: ticket.subject,
      category_label: CATEGORY_LABELS[ticket.category] || ticket.category,
      priority_label: PRIORITY_LABELS[ticket.priority] || ticket.priority,
      status_label: STATUS_LABELS[ticket.status] || ticket.status,
      message_body: messageBody,
      inbox_url: `${APP_URL}/support-inbox`,
    };

    await Promise.allSettled(
      admins
        .filter((admin) => admin.email)
        .map((admin) =>
          base44.asServiceRole.integrations.Core.SendEmail({
            to: admin.email,
            template_name: 'SupportTicketAlert',
            variables,
            category: 'transactional',
          }),
        ),
    );
  } catch (err) {
    console.error('supportPortalApi: admin alert failed', err?.message);
  }
}

async function emailCustomer(base44, ticket, replyBody) {
  try {
    if (!ticket.submitter_email) return;
    const firstName = String(ticket.submitter_name || 'there').split(' ')[0];
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: ticket.submitter_email,
      template_name: 'SupportTicketReply',
      variables: {
        first_name: firstName,
        ticket_number: ticket.ticket_number,
        subject: ticket.subject,
        reply_body: replyBody,
        status_label: STATUS_LABELS[ticket.status] || ticket.status,
        resolution_note: ticket.resolution_note || 'None yet.',
        portal_url: `${APP_URL}/support-portal`,
      },
      category: 'transactional',
    });
  } catch (err) {
    console.error('supportPortalApi: customer reply email failed', err?.message);
  }
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = clean(body.action, 30);
    const ip = getClientIp(req);

    if (action === 'submit') {
      const limited = await enforceRateLimit(req, base44, 'supportSubmit', ip, 5, 3600000);
      if (limited) return limited;

      const submitterName = clean(body.submitter_name, 120);
      const submitterEmail = lower(body.submitter_email, 200);
      const companyName = clean(body.company_name, 150);
      const category = CATEGORIES.includes(body.category) ? body.category : 'other';
      const priority = PRIORITIES.includes(body.priority) ? body.priority : 'medium';
      const subject = clean(body.subject, 200);
      const description = clean(body.description, 5000);

      if (!submitterName) {
        return Response.json({ error: 'Please enter your name.' }, { status: 400 });
      }
      if (!EMAIL_RE.test(submitterEmail)) {
        return Response.json({ error: 'Please enter a valid email address.' }, { status: 400 });
      }
      if (!subject) {
        return Response.json({ error: 'Please enter a subject.' }, { status: 400 });
      }
      if (description.length < 5) {
        return Response.json({ error: 'Please describe the issue in a little more detail.' }, { status: 400 });
      }

      const now = new Date().toISOString();
      const ticketNumber = await generateTicketNumber(base44);
      const accessCode = crypto.randomUUID();

      const ticket = await base44.asServiceRole.entities.SupportTicket.create({
        ticket_number: ticketNumber,
        access_code: accessCode,
        submitter_name: submitterName,
        submitter_email: submitterEmail,
        company_name: companyName,
        category,
        priority,
        subject,
        description,
        status: 'open',
        messages: [
          {
            author: 'customer',
            author_name: submitterName,
            author_email: submitterEmail,
            body: description,
            at: now,
          },
        ],
        last_activity_at: now,
        source_ip: ip || '',
      });

      await alertAdmins(base44, ticket, 'new', description);
      await sendHolidayAutoReply(base44, { to: submitterEmail, name: submitterName });

      return Response.json({
        success: true,
        ticket_number: ticket.ticket_number,
        access_code: accessCode,
        ticket: publicTicket(ticket),
      });
    }

    if (action === 'lookup') {
      const limited = await enforceRateLimit(req, base44, 'supportLookup', ip, 40, 600000);
      if (limited) return limited;

      const ticketNumber = clean(body.ticket_number, 40).toUpperCase();
      const accessCode = clean(body.access_code, 80);
      if (!ticketNumber || !accessCode) {
        return Response.json({ error: 'Enter both your ticket number and access code.' }, { status: 400 });
      }

      const page = await base44.asServiceRole.entities.SupportTicket.filter(
        { ticket_number: ticketNumber, access_code: accessCode },
        { limit: 1 },
      );
      const ticket = (page.items || [])[0];
      if (!ticket) {
        return Response.json({ error: 'No ticket matches that number and access code.' }, { status: 404 });
      }
      return Response.json({ success: true, ticket: publicTicket(ticket) });
    }

    if (action === 'reply') {
      const limited = await enforceRateLimit(req, base44, 'supportReply', ip, 20, 3600000);
      if (limited) return limited;

      const ticketNumber = clean(body.ticket_number, 40).toUpperCase();
      const accessCode = clean(body.access_code, 80);
      const messageBody = clean(body.message, 4000);

      if (!ticketNumber || !accessCode) {
        return Response.json({ error: 'Enter both your ticket number and access code.' }, { status: 400 });
      }
      if (!messageBody) {
        return Response.json({ error: 'Please enter a message.' }, { status: 400 });
      }

      const page = await base44.asServiceRole.entities.SupportTicket.filter(
        { ticket_number: ticketNumber, access_code: accessCode },
        { limit: 1 },
      );
      const existing = (page.items || [])[0];
      if (!existing) {
        return Response.json({ error: 'No ticket matches that number and access code.' }, { status: 404 });
      }

      const now = new Date().toISOString();
      const messages = Array.isArray(existing.messages) ? [...existing.messages] : [];
      messages.push({
        author: 'customer',
        author_name: existing.submitter_name || 'Customer',
        author_email: existing.submitter_email || '',
        body: messageBody,
        at: now,
      });

      const reopen = ['waiting_on_customer', 'resolved', 'closed'].includes(existing.status);
      const patch = {
        messages,
        last_activity_at: now,
        ...(reopen ? { status: 'open' } : {}),
      };

      const updated = await base44.asServiceRole.entities.SupportTicket.update(existing.id, patch);
      await alertAdmins(base44, updated, 'reply', messageBody);

      return Response.json({ success: true, ticket: publicTicket(updated) });
    }

    if (action === 'staff_update') {
      const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
      if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
      if (user.role !== 'admin') {
        return Response.json({ error: 'Administrator access is required.' }, { status: 403 });
      }

      const ticketId = clean(body.ticket_id, 80);
      if (!ticketId) {
        return Response.json({ error: 'ticket_id is required.' }, { status: 400 });
      }

      const existing = await base44.asServiceRole.entities.SupportTicket.get(ticketId).catch((e) =>
        e.status === 404 ? null : Promise.reject(e),
      );
      if (!existing) {
        return Response.json({ error: 'Ticket not found.' }, { status: 404 });
      }

      const messageBody = clean(body.message, 4000);
      const status = STATUSES.includes(body.status) ? body.status : null;
      const hasResolution = typeof body.resolution_note === 'string';
      const resolutionNote = hasResolution ? clean(body.resolution_note, 2000) : null;

      const now = new Date().toISOString();
      const patch = { last_activity_at: now };
      const messages = Array.isArray(existing.messages) ? [...existing.messages] : [];

      if (messageBody) {
        messages.push({
          author: 'support',
          author_name: user.full_name || user.email || 'JTAP Kitchen Support',
          author_email: user.email || '',
          body: messageBody,
          at: now,
        });
        patch.messages = messages;
      }

      if (status) {
        patch.status = status;
        if (status === 'resolved') {
          patch.resolved_at = now;
          patch.resolved_by = user.full_name || user.email || '';
        } else if (status !== 'closed') {
          patch.resolved_at = '';
          patch.resolved_by = '';
        }
      }

      if (hasResolution) patch.resolution_note = resolutionNote;

      const updated = await base44.asServiceRole.entities.SupportTicket.update(existing.id, patch);

      // Tell the customer when there is a reply, or when the ticket is resolved.
      if (messageBody || status === 'resolved') {
        const bodyForEmail =
          messageBody ||
          resolutionNote ||
          'Your support ticket has been marked as resolved. Reply from the Support Portal if you need anything else.';
        await emailCustomer(base44, updated, bodyForEmail);
      }

      return Response.json({ success: true, ticket: updated });
    }

    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error) {
    console.error('supportPortalApi error:', error);
    return Response.json(
      { error: error?.message || 'Something went wrong. Please try again.' },
      { status: 500 },
    );
  }
}