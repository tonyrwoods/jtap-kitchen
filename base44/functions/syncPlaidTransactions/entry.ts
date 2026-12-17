import { createClientFromRequest } from "npm:@base44/sdk@0.8.54";
import { plaidBaseUrl, plaidCredentials } from "../../shared/plaid.js";
import { enforceRateLimit } from "../../shared/rateLimit.js";

// Pull posted transactions from every linked bank account into the
// reconciliation ledger. Admin-only: it reads real bank data.
// Uses Plaid /transactions/sync with a stored cursor, so the first run pulls
// history and later runs only bring what changed.

async function plaidPost(baseUrl, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error_message || `Plaid request failed (${res.status})`);
    error.plaidCode = data.error_code;
    throw error;
  }
  return data;
}

const isoDate = (value) => String(value || "").slice(0, 10);
const isDebit = (amount) => Number(amount) > 0; // Plaid: positive = money out

function toRow(txn, paymentMethodId, label) {
  return {
    payment_method_id: paymentMethodId,
    payment_method_label: label,
    transaction_date: isoDate(txn.date),
    description: txn.merchant_name || txn.name || "",
    amount: Math.abs(Number(txn.amount) || 0),
    transaction_type: isDebit(txn.amount) ? "Debit" : "Credit",
    reference_number: txn.check_number || "",
    plaid_transaction_id: txn.transaction_id,
    reconciliation_status: "Unmatched",
    matched_to: "unmatched",
  };
}

export default async function (req) {
  const base44 = createClientFromRequest(req);
  let user = null;
  try {
    user = await base44.auth.me();
  } catch {
    user = null;
  }
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "admin") {
    return Response.json(
      { error: "Administrator access is required to sync bank transactions." },
      { status: 403 },
    );
  }

  const limited = await enforceRateLimit(req, base44, "plaid-sync", user.id, 6, 600000);
  if (limited) return limited;

  const { clientId, secret, configured } = plaidCredentials();
  if (!configured) {
    return Response.json({ error: "Bank linking is not configured." }, { status: 500 });
  }

  let baseUrl;
  try {
    baseUrl = plaidBaseUrl();
  } catch (urlError) {
    console.error("syncPlaidTransactions: unusable PLAID_ENV —", urlError.message);
    return Response.json({ error: urlError.message }, { status: 500 });
  }

  const linked = await base44.asServiceRole.entities.LinkedBankAccount.filter({ is_active: true });
  if (linked.length === 0) {
    return Response.json(
      { error: "No bank account is linked yet. Link a bank account first." },
      { status: 400 },
    );
  }

  const results = [];
  let imported = 0;
  let updated = 0;

  for (const account of linked) {
    const label = `${account.bank_name || "Bank"} ···· ${account.account_number || ""}`.trim();
    try {
      // Every linked account needs a payment method so its transactions sit in
      // the ledger beside the CSV imports and can be filtered by account.
      let paymentMethodId = account.payment_method_id;
      if (!paymentMethodId) {
        const method = await base44.asServiceRole.entities.PaymentMethod.create({
          nickname: account.account_name || label,
          type: "Bank Account",
          bank_name: account.bank_name || "Bank",
          account_last4: account.account_number || "",
          account_holder: account.user_email || "",
          is_active: true,
        });
        paymentMethodId = method.id;
        await base44.asServiceRole.entities.LinkedBankAccount.update(account.id, {
          payment_method_id: paymentMethodId,
        });
      }

      let cursor = account.transactions_cursor || undefined;
      const added = [];
      const modified = [];
      let hasMore = true;
      let pages = 0;
      while (hasMore && pages < 20) {
        pages += 1;
        const data = await plaidPost(baseUrl, "/transactions/sync", {
          client_id: clientId,
          secret,
          access_token: account.plaid_access_token,
          count: 250,
          ...(cursor ? { cursor } : {}),
        });
        added.push(...(data.added || []));
        modified.push(...(data.modified || []));
        if (data.next_cursor) cursor = data.next_cursor;
        hasMore = Boolean(data.has_more);
      }

      // Pending rows are skipped: Plaid removes them once they post, which
      // would otherwise leave duplicates in the ledger.
      const posted = added.filter((txn) => !txn.pending && txn.transaction_id);

      const alreadyStored = new Set();
      for (let i = 0; i < posted.length; i += 100) {
        const ids = posted.slice(i, i + 100).map((txn) => txn.transaction_id);
        const page = await base44.asServiceRole.entities.BankTransaction.filter(
          { plaid_transaction_id: { $in: ids } },
          { limit: 100 },
        );
        (page.items || []).forEach((row) => alreadyStored.add(row.plaid_transaction_id));
      }

      const newRows = posted
        .filter((txn) => !alreadyStored.has(txn.transaction_id))
        .map((txn) => toRow(txn, paymentMethodId, label));

      for (let i = 0; i < newRows.length; i += 100) {
        await base44.asServiceRole.entities.BankTransaction.bulkCreate(newRows.slice(i, i + 100));
      }

      // Banks correct posted transactions; keep our copy in step.
      let modifiedCount = 0;
      for (const txn of modified.filter((t) => !t.pending && t.transaction_id)) {
        const page = await base44.asServiceRole.entities.BankTransaction.filter(
          { plaid_transaction_id: txn.transaction_id },
          { limit: 1 },
        );
        const existing = (page.items || [])[0];
        if (!existing) continue;
        const row = toRow(txn, paymentMethodId, label);
        await base44.asServiceRole.entities.BankTransaction.update(existing.id, {
          transaction_date: row.transaction_date,
          description: row.description,
          amount: row.amount,
          transaction_type: row.transaction_type,
        });
        modifiedCount += 1;
      }

      await base44.asServiceRole.entities.LinkedBankAccount.update(account.id, {
        transactions_cursor: cursor,
        last_synced_at: new Date().toISOString(),
      });

      imported += newRows.length;
      updated += modifiedCount;
      results.push({ account: label, imported: newRows.length, updated: modifiedCount });
    } catch (err) {
      console.error("syncPlaidTransactions: account failed", {
        label,
        code: err.plaidCode,
        message: err.message,
      });
      results.push({ account: label, imported: 0, updated: 0, error: err.message });
    }
  }

  return Response.json({ success: true, imported, updated, accounts: results });
}