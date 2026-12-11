import assert from "node:assert/strict";
import test from "node:test";
import { HOLD_MS, makePledge, readPledge } from "../kit/pledge.js";
import { answerPledge } from "../kit/shop-api.js";

const facts = { shop: "KILN", item: "BOX", round: "7K2MQ4", quantity: 150, secret: "s1" };

test("a pledge reads back as it was written", async () => {
  const { code } = await makePledge(facts);
  const read = await readPledge(code, facts);
  assert.deepEqual([read.ok, read.quantity, read.item, read.round], [true, 150, "BOX", "7K2MQ4"]);
});

test("a changed quantity, item, round, expiry or signature is refused", async () => {
  const { code } = await makePledge(facts);
  for (const [part, value] of [[1, "999"], [2, "TOTE"], [3, "AAAAAA"], [4, "ZZZZZZZZ"], [5, "000000000000"]]) {
    const parts = code.split("-");
    parts[part] = value;
    assert.equal((await readPledge(parts.join("-"), facts)).ok, false, `part ${part}`);
  }
});

test("another shop's secret or name is refused", async () => {
  const { code } = await makePledge(facts);
  assert.equal((await readPledge(code, { ...facts, secret: "s2" })).ok, false);
  assert.equal((await readPledge(code, { ...facts, shop: "SUDS" })).ok, false);
});

test("a pledge expires exactly when it says", async () => {
  const now = 1_800_000_000_000;
  const { code } = await makePledge({ ...facts, now });
  assert.equal((await readPledge(code, { ...facts, now: now + HOLD_MS - 1 })).ok, true);
  assert.equal((await readPledge(code, { ...facts, now: now + HOLD_MS })).ok, false);
});

test("nonsense is refused, not thrown", async () => {
  for (const bad of [null, "", "x", "KILN-1-2-3-4-5-6", "KILN-----"]) {
    assert.equal((await readPledge(bad, facts)).ok, false);
  }
});

test("a missing secret stops the shop from signing", async () => {
  await assert.rejects(makePledge({ ...facts, secret: "" }));
});

test("a shop's refusal never reveals its limit", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ items: [{ id: "BOX", priceCents: 71 }] })));
  const ask = async (policy, item = "BOX") => {
    const request = new Request(`https://shop.example/api/pledge?item=${item}&round=7K2MQ4`);
    return (await answerPledge({ request, env: { SECRET: "s", POLICY: JSON.stringify(policy) } }, { shop: "KILN", supplier: "https://b.example" })).json();
  };
  const dear = await ask({ BOX: { quantity: 150, maxCents: 70 } });
  const never = await ask({});
  assert.deepEqual(dear, never);
  assert.equal((await ask({ BOX: { quantity: 150, maxCents: 71 } })).quantity, 150);
});
