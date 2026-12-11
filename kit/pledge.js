// Quorum Kit: conditional pledges that a shop's own server can vouch for.
// No dependencies. Runs anywhere with Web Crypto: Cloudflare, Deno, Node 22+.
//
// A pledge is a short code, such as KILN-150-BOX-7K2MQ4-MJ2X9ABC-0F3A9C21B7D4:
// who, how many, what, for which group order, until when, and a signature.
// It holds no price limit and no customer data. Nothing is stored: an unused
// pledge simply expires.

const encoder = new TextEncoder();
export const HOLD_MS = 30 * 60 * 1000;
export const ROUND = /^[A-Z0-9]{6}$/;

/** Sign text with a secret. Returns 12 upper-case hex characters. */
export async function sign(secret, text) {
  if (!secret) throw new Error("The signing secret is missing.");
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
  return [...bytes.slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Compare two strings without leaking where they differ. */
export function same(a, b) {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return difference === 0;
}

/** Make a pledge code for one group order. */
export async function makePledge({ shop, quantity, item, round, secret, now = Date.now() }) {
  const expires = now + HOLD_MS;
  const body = [shop, quantity, item, round, expires.toString(36).toUpperCase()].join("-");
  return { code: `${body}-${await sign(secret, body)}`, quantity, expires };
}

/** Read a pledge code back. Returns {ok: true, ...facts} or {ok: false, reason}. */
export async function readPledge(code, { shop, secret, now = Date.now() }) {
  const parts = String(code || "").split("-");
  if (parts.length !== 6 || parts[0] !== shop) return { ok: false, reason: "This is not one of our pledges." };
  const [, quantity, item, round, expiry, signature] = parts;
  if (!same(await sign(secret, parts.slice(0, 5).join("-")), signature)) {
    return { ok: false, reason: "The signature does not match. We did not write this pledge." };
  }
  const expires = parseInt(expiry, 36);
  if (!(expires > now)) return { ok: false, reason: "This pledge has expired." };
  return { ok: true, shop, quantity: Number(quantity), item, round, expires };
}

/** JSON reply that any website may read. Never send a secret through it. */
export function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    },
  });
}
