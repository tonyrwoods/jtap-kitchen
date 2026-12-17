import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { plaidBaseUrl, plaidCredentials } from '../../shared/plaid.js';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    // Bank linking belongs to the admin reconciliation surface: a regular app
    // account must not be able to start a Plaid Link session against our credentials.
    if (user.role !== 'admin') {
      return Response.json({ error: 'Administrator access is required to link bank accounts.' }, { status: 403 });
    }

    const { clientId, secret, configured } = plaidCredentials();
    if (!configured) {
      console.error('createPlaidLinkToken: PLAID_CLIENT_ID / PLAID_SECRET not configured');
      return Response.json({ error: 'Bank linking is not configured.' }, { status: 500 });
    }

    let plaidUrl;
    try {
      plaidUrl = `${plaidBaseUrl()}/link/token/create`;
    } catch (urlError) {
      console.error('createPlaidLinkToken: unusable PLAID_ENV —', urlError.message);
      return Response.json({ error: urlError.message }, { status: 500 });
    }

    const response = await fetch(plaidUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        secret: secret,
        client_name: 'JTAP Kitchen',
        user: {
          client_user_id: user.id,
        },
        language: 'en',
        country_codes: ['US'],
        products: ['auth', 'transactions'],
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('createPlaidLinkToken: Plaid rejected the request', {
        status: response.status,
        code: data.error_code,
        message: data.error_message,
      });
      return Response.json({ error: data.error_message || 'Failed to create link token' }, { status: response.status });
    }

    return Response.json({
      link_token: data.link_token,
      expiration: data.expiration,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});