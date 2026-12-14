// Shared Stripe Checkout Session creation for this app's own payment flows
// (takeout, pay-at-table, gift cards). All amounts are in cents.
// Secrets are read by the calling function and passed in as secretKey.

const STRIPE_SESSIONS_URL = "https://api.stripe.com/v1/checkout/sessions";

export async function createStripeCheckoutSession({
  secretKey,
  lineItems,
  metadata,
  successUrl,
  cancelUrl,
  customerEmail,
  clientReferenceId,
}) {
  if (!secretKey) throw new Error("Stripe secret key is not configured");

  const body = new URLSearchParams();
  body.append("mode", "payment");
  lineItems.forEach((item, index) => {
    body.append(`line_items[${index}][quantity]`, String(item.quantity ?? 1));
    body.append(`line_items[${index}][price_data][currency]`, item.currency || "usd");
    body.append(`line_items[${index}][price_data][unit_amount]`, String(Math.round(item.unitAmount)));
    body.append(`line_items[${index}][price_data][product_data][name]`, String(item.name));
  });
  for (const [key, value] of Object.entries(metadata || {})) {
    if (value === undefined || value === null || value === "") continue;
    body.append(`metadata[${key}]`, String(value).slice(0, 500));
  }
  body.append("success_url", successUrl);
  body.append("cancel_url", cancelUrl);
  if (customerEmail) body.append("customer_email", customerEmail);
  if (clientReferenceId) body.append("client_reference_id", String(clientReferenceId));

  const res = await fetch(STRIPE_SESSIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Stripe checkout failed (${res.status}): ${detail.slice(0, 500)}`);
  }

  const session = await res.json();
  if (!session?.id || !session?.url) {
    throw new Error("Stripe checkout returned no redirect URL");
  }
  return session;
}