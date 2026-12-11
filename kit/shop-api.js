// Quorum Kit: the two endpoints a shop needs.
//   GET /api/pledge?item=BOX&round=7K2MQ4   "Will you join?"  -> a pledge, or a plain no
//   GET /api/verify?code=...                "Did you say this?" -> yes or no
//
// The owner's rules live in the POLICY secret, such as
//   {"BOX": {"quantity": 150, "maxCents": 70}}
// and never leave the server. A refusal never says why: "too expensive" would
// reveal the limit. The price comes from the supplier's public catalog, not from
// the caller, so nobody can find the limit by trying prices.

import { makePledge, readPledge, reply, ROUND } from "./pledge.js";

export async function answerPledge({ request, env }, { shop, supplier }) {
  const query = new URL(request.url).searchParams;
  const item = query.get("item") || "";
  const round = query.get("round") || "";
  if (!/^[A-Z]{2,8}$/.test(item) || !ROUND.test(round)) {
    return reply({ ok: false, reason: "Give an item code and a six-character round." }, 400);
  }
  const policy = JSON.parse(env.POLICY || "{}");
  const rule = Object.hasOwn(policy, item) ? policy[item] : null;
  let price = Infinity;
  try {
    const catalog = await (await fetch(`${supplier}/catalog.json`)).json();
    price = catalog.items.find((entry) => entry.id === item)?.priceCents ?? Infinity;
  } catch {
    return reply({ ok: false, reason: "We could not check the supplier's price, so we promised nothing." }, 503);
  }
  if (!rule || price > rule.maxCents) return reply({ ok: false, reason: "Not this time." });
  const pledge = await makePledge({ shop, item, round, quantity: rule.quantity, secret: env.SECRET });
  return reply({
    ok: true,
    code: pledge.code,
    quantity: pledge.quantity,
    expires: new Date(pledge.expires).toISOString(),
    condition: "Only if the group reaches the supplier's minimum before this expires.",
  });
}

export async function answerVerify({ request, env }, { shop }) {
  const code = new URL(request.url).searchParams.get("code");
  return reply(await readPledge(code, { shop, secret: env.SECRET }));
}
