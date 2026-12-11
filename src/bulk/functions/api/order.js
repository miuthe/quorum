import { checkOrder, reference } from "../../lib/order.js";
import { reply, same } from "../../lib/pledge.js";

// POST: check an order, and place it when "confirm" is true. Only this site's own window calls it.
export async function onRequestPost({ request, env }) {
  const here = new URL(request.url).origin;
  if (request.headers.get("Origin") !== here) return reply({ ok: false, reason: "Orders are confirmed in our own window." }, 403);
  let order;
  try { order = await request.json(); } catch { return reply({ ok: false, reason: "That is not an order." }, 400); }
  const result = await checkOrder(order || {}, here);
  if (!result.ok || order.confirm !== true) return reply(result);
  return reply({ ...result, reference: await reference(env.SECRET, { round: order.round, item: order.item, total: result.total }) });
}

// GET: did we write this reference?
export async function onRequestGet({ request, env }) {
  const query = new URL(request.url).searchParams;
  const facts = { round: query.get("round"), item: query.get("item"), total: query.get("total") };
  return reply({ ok: same(await reference(env.SECRET, facts), query.get("reference") || "") });
}
