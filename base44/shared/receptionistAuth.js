// Auth for the AI receptionist (RestoVoice AI) endpoints.
//
// The receptionist is a separate app, so it cannot present an app-user session.
// It authenticates with a shared key compared in constant time. The key is read
// from the `x-receptionist-key` header (the documented one), and also from
// `x-restovoice-key`, `x-api-key` or an `Authorization: Bearer <key>` header, so
// a caller that sends the right secret under a different name still gets in.
// Signed-in admins are also allowed through — that is how the team can test an
// endpoint from inside this app.
import { secrets } from "base44:runtime";

const KEY_HEADERS = ["x-receptionist-key", "x-restovoice-key", "x-api-key"];

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function providedKey(req) {
  for (const name of KEY_HEADERS) {
    const value = String(req.headers.get(name) || "").trim();
    if (value) return value;
  }
  const authorization = String(req.headers.get("authorization") || "").trim();
  return authorization.replace(/^Bearer\s+/i, "").trim();
}

function hasReceptionistKey(req) {
  let expected = "";
  try {
    expected = String(secrets.get("RECEPTIONIST_API_KEY") || "").trim();
  } catch {
    return false;
  }
  if (!expected) return false;
  const provided = providedKey(req);
  if (!provided) return false;
  return safeEqual(provided, expected);
}

export async function authorizeReceptionist(req, base44) {
  if (hasReceptionistKey(req)) return true;
  const user = await base44.auth.me().catch(() => null);
  return user?.role === "admin";
}

// What this app expects, without ever revealing the key itself: the header
// names it reads and whether a secret is readable at runtime. Shared by the
// health answer and the rejection so both tell the same story.
export function authDiagnostics() {
  let configured = false;
  try {
    configured = Boolean(String(secrets.get("RECEPTIONIST_API_KEY") || "").trim());
  } catch {
    configured = false;
  }
  return {
    expected_header: "x-receptionist-key",
    accepted_headers: [...KEY_HEADERS, "authorization (Bearer)"],
    secret_configured: configured,
  };
}

// Says which key header arrived (names only, never values) so a rejected
// hand-off can be diagnosed instead of looking like a mystery 401. A body
// shaped like this means the request DID reach the function; a bare 401 with
// no body means something in front of the function refused it.
export function unauthorized(req) {
  const received = [];
  try {
    req?.headers?.forEach?.((_value, name) => {
      if (/key|auth/i.test(name)) received.push(name.toLowerCase());
    });
  } catch {
    // header inspection is best-effort only
  }
  const provided = providedKey(req);
  let expectedLength = 0;
  try {
    expectedLength = String(secrets.get("RECEPTIONIST_API_KEY") || "").trim().length;
  } catch {
    expectedLength = 0;
  }
  return Response.json({
    error: "Unauthorized",
    rejected_by: "receptionistAuth (inside the function)",
    ...authDiagnostics(),
    key_headers_received: received,
    key_received: Boolean(provided),
    // Only whether the two are the same length — never the value or its length.
    // A length mismatch means one side has extra or missing characters.
    same_length: provided ? provided.length === expectedLength : null,
    hint: "No key header listed means it never arrived. same_length:false means one side carries extra or missing characters (a trailing newline or a shortened paste). same_length:true means the two values simply differ.",
  }, { status: 401 });
}