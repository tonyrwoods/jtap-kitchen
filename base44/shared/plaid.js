// Shared Plaid settings.
// PLAID_ENV holds an environment NAME ("sandbox" or "production"), but it has
// been pasted with stray whitespace or as a full host, which built an invalid
// request URL (https://******.plaid.com) and broke bank linking. Normalize any
// sane value to a real host and report clearly when it cannot be resolved.

export function plaidBaseUrl() {
  const raw = (Deno.env.get('PLAID_ENV') || '').trim().toLowerCase();
  let host = raw
    .replace(/^https?:\/\//, '')  // drop any protocol
    .replace(/\/.*$/, '')         // drop any path
    .replace(/\s+/g, '');         // drop stray whitespace/newlines

  if (!host) host = 'sandbox.plaid.com';
  if (!host.includes('.')) host = `${host}.plaid.com`;

  if (!/^[a-z0-9.-]+\.plaid\.com$/.test(host)) {
    throw new Error('PLAID_ENV must be "sandbox" or "production". Update it on the Secrets page.');
  }
  return `https://${host}`;
}

export function plaidCredentials() {
  const clientId = (Deno.env.get('PLAID_CLIENT_ID') || '').trim();
  const secret = (Deno.env.get('PLAID_SECRET') || '').trim();
  return { clientId, secret, configured: Boolean(clientId && secret) };
}