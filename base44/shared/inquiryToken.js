// Shared HMAC token for the post-checkout "deposit confirmed" link.
//
// The inquiry id used to be the only thing protecting that page, so anyone who
// saw a forwarded or guessed link could read that customer's inquiry. The link
// now carries a signature over the id, checked with an app secret, so only a
// link this app generated is accepted.
//
// Uses the Web Crypto API (available in Deno backend functions), matching
// shared/unsubscribeToken.js. The message is prefixed so a token minted for
// one purpose can never be replayed as another.

const encoder = new TextEncoder();
const SECRET_NAME = 'RESERVATION_CONFIRM_SECRET';

async function getKey() {
  const secret = Deno.env.get(SECRET_NAME);
  if (!secret) throw new Error(`${SECRET_NAME} not set`);
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function toHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function message(id) {
  return `inquiry:${String(id || '').trim()}`;
}

export async function generateInquiryToken(id) {
  if (!id) return '';
  const key = await getKey();
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(message(id))));
}

export async function verifyInquiryToken(id, token) {
  if (!id || !token) return false;
  try {
    const expected = await generateInquiryToken(id);
    if (expected.length !== token.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) {
      diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}