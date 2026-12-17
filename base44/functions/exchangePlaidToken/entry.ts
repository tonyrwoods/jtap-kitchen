import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { plaidBaseUrl, plaidCredentials } from '../../shared/plaid.js';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    // This stores a Plaid access token for the bank feed used by admin
    // reconciliation, so only an administrator may complete the exchange.
    if (user.role !== 'admin') {
      return Response.json({ error: 'Administrator access is required to link bank accounts.' }, { status: 403 });
    }

    const { publicToken } = await req.json();

    if (!publicToken) {
      return Response.json({ error: 'Missing publicToken' }, { status: 400 });
    }

    const { clientId, secret, configured } = plaidCredentials();
    if (!configured) {
      console.error('exchangePlaidToken: PLAID_CLIENT_ID / PLAID_SECRET not configured');
      return Response.json({ error: 'Bank linking is not configured.' }, { status: 500 });
    }

    let baseUrl;
    try {
      baseUrl = plaidBaseUrl();
    } catch (urlError) {
      console.error('exchangePlaidToken: unusable PLAID_ENV —', urlError.message);
      return Response.json({ error: urlError.message }, { status: 500 });
    }

    const plaidUrl = `${baseUrl}/item/public_token/exchange`;

    // Exchange public token for access token
    const response = await fetch(plaidUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        secret: secret,
        public_token: publicToken,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      return Response.json({ error: data.error_message || 'Failed to exchange token' }, { status: response.status });
    }

    const { access_token, item_id } = data;

    // Get account info
    const accountUrl = `${baseUrl}/auth/get`;
    const accountResponse = await fetch(accountUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        secret: secret,
        access_token: access_token,
      }),
    });

    const accountData = await accountResponse.json();

    if (!accountResponse.ok) {
      return Response.json({ error: 'Failed to retrieve account info' }, { status: accountResponse.status });
    }

    // Store every account on the item together with the item's access token, so
    // balances and transactions can be pulled later. Re-linking the same bank
    // updates the existing row instead of adding a duplicate.
    const accounts = accountData.accounts || [];
    const existing = await base44.entities.LinkedBankAccount.filter({ plaid_item_id: item_id });
    const byAccountNumber = new Map(existing.map((row) => [row.account_number, row]));

    for (const account of accounts) {
      const fields = {
        user_email: user.email,
        plaid_item_id: item_id,
        plaid_access_token: access_token,
        bank_name: accountData.item?.institution_id || 'Unknown',
        account_name: account.name,
        account_number: account.mask,
        account_type: account.type,
        subtype: account.subtype,
        is_active: true,
      };
      const match = byAccountNumber.get(account.mask);
      if (match) {
        await base44.entities.LinkedBankAccount.update(match.id, fields);
      } else {
        await base44.entities.LinkedBankAccount.create(fields);
      }
    }

    return Response.json({
      success: true,
      message: 'Bank account linked successfully',
      accounts: accounts.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});