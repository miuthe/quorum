// The supplier's own rules. It trusts no total from the caller: it asks every shop
// whether it really wrote its pledge, then adds up the answers itself.
import { ROUND, sign } from "./pledge.js";

const SHOPS = { KILN: "__KILN__", SUDS: "__SUDS__", STACKS: "__STACKS__" };

export async function checkOrder({ item, quantity, round, codes }, origin) {
  const no = (reason) => ({ ok: false, reason });
  const catalog = await (await fetch(`${origin}/catalog.json`)).json();
  const product = catalog.items.find((entry) => entry.id === item);
  if (!product) return no("We do not sell that item.");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 5000) return no("Your own quantity must be from 1 to 5000.");
  if (!ROUND.test(String(round))) return no("The round code is not valid.");
  if (!Array.isArray(codes) || codes.length > 10) return no("Send up to ten pledge codes.");
  const lines = [];
  for (const code of codes) {
    const id = String(code).split("-")[0];
    if (!Object.hasOwn(SHOPS, id)) return no("One pledge comes from a shop we do not know.");
    if (lines.some((line) => line.shop === id)) return no(`${id} is listed twice.`);
    let pledge;
    try {
      pledge = await (await fetch(`${SHOPS[id]}/api/verify?code=${encodeURIComponent(code)}`)).json();
    } catch {
      return no(`We could not reach ${id} to check its pledge.`);
    }
    if (!pledge.ok) return no(`${id}: ${pledge.reason}`);
    if (pledge.item !== item || pledge.round !== round) return no(`${id}'s pledge is for another order.`);
    lines.push({ shop: id, quantity: pledge.quantity });
  }
  const total = quantity + lines.reduce((sum, line) => sum + line.quantity, 0);
  if (total < product.minimum) return no(`That makes ${total}. Our minimum is ${product.minimum}, so nobody is charged.`);
  return { ok: true, product, quantity, round, lines, total };
}

// The same order always gets the same reference, so sending it twice is harmless.
export async function reference(secret, { round, item, total }) {
  return `BB-${(await sign(secret, ["order", round, item, total].join("|"))).slice(0, 8)}`;
}
