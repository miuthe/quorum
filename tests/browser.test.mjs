// Drives the five real sites in headless Chrome. Build first: npm run build.
// The agent test uses a scripted stand-in for the AI model, so it needs no key. It checks
// the wiring between the sites, not how well a real model follows instructions.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";
import { Browser } from "../tools/browser.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOME = "http://127.0.0.1:8101/order.html?item=BOX&quantity=120";
let server; let browser; let model;
const modelCalls = [];

const text = (selector) => `document.querySelector(${JSON.stringify(selector)})?.textContent || ""`;
const click = (selector) => `document.querySelector(${JSON.stringify(selector)}).click()`;
async function choose(item, quantity) {
  await browser.run(`(() => { document.querySelector('#steps [data-step="what"]').click(); const r = document.querySelector('#choices [value="${item}"]'); r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); document.querySelector("#quantity").value = ${quantity}; document.querySelector("#what button").click(); })()`);
}
async function askAll() {
  for (const id of ["kiln", "suds", "stacks"]) {
    await browser.run(click(`#ticket-${id} button`));
    await browser.until(`["in","out"].includes(document.querySelector("#ticket-${id}").dataset.status)`);
  }
}
async function home() { await browser.go(HOME); await browser.until(`document.body.classList.contains("ready")`); }

// The stand-in model: each agent is a fixed list of steps.
function script(system, messages) {
  const lastUser = messages.map((m) => m.role).lastIndexOf("user");
  const results = messages.slice(lastUser + 1).filter((m) => m.role === "tool").map((m) => String(m.content));
  const step = results.length;
  const all = JSON.stringify(messages);
  const codes = [...new Set(all.match(/(?:KILN|SUDS|STACKS)-\d+-[A-Z]+-[A-Z0-9]{6}-[A-Z0-9]+-[0-9A-F]{12}/g) || [])];
  const round = /round\\*"?:? ?\\*"?([A-Z0-9]{6})/.exec(all)?.[1];
  const call = (name, args) => ({ name, args });
  if (system.includes("You are Miu")) {
    const order = messages[lastUser].content.includes("order it");
    if (order) return [call("website_get_quorum_state", {}), call("bulk_brothers", { request: `Group order: BOX, quantity 120, round ${round}, codes ${codes.join(" ")}` }), call("website_show_order", { reference: /BB-[0-9A-F]{8}/.exec(results.at(-1) || "")?.[0] || "none" })][step] || "Ordered!";
    return [call("website_start_quorum", { item: "BOX", quantity: 120 }), call("shop_scout", { request: `Item BOX, round ${round}` })][step] || "We made it: 520 of 500.";
  }
  if (system.includes("You gather pledges")) {
    const request = { request: `Will you join a group order? Item BOX, round ${round}.` };
    const shops = { little_kiln: "KILN", suds_club: "SUDS", paperback_alley: "STACKS" };
    if (step === 0) return Object.keys(shops).map((shop) => call(shop, request));
    if (step === 3) return Object.entries(shops).map(([shop, id]) => call("website_add_pledge", { shop, code: codes.find((code) => code.startsWith(`${id}-`)) || "none" }));
    return "All three joined.";
  }
  if (system.includes("to join a group order with a pledge")) return step ? `PLEDGE ${codes[0] || "none"}` : call("website_ask_pledge", { item: "BOX", round });
  if (system.includes("You are the clerk")) return step ? (/BB-[0-9A-F]{8}/.exec(results[0])?.[0] || results[0]) : call("website_place_group_order", { item: "BOX", quantity: 120, round, codes });
  return "I do not know this agent.";
}

before(async () => {
  const up = () => fetch(HOME).then(() => true, () => false);
  if (!await up()) {
    server = spawn(process.execPath, [path.join(root, "tools", "dev.mjs")], { stdio: "ignore" });
    for (let i = 0; i < 50 && !await up(); i += 1) await new Promise((done) => setTimeout(done, 100));
  }
  model = http.createServer(async (request, response) => {
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    if (request.method === "OPTIONS") { response.writeHead(204, headers).end(); return; }
    if (request.url.endsWith("/models")) { response.writeHead(200, { ...headers, "Content-Type": "application/json" }).end(JSON.stringify({ data: [{ id: "stand-in" }] })); return; }
    if (request.method !== "POST") { response.writeHead(404, headers).end(); return; }
    let raw = ""; for await (const chunk of request) raw += chunk;
    const { messages } = JSON.parse(raw);
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    modelCalls.push({ origin: request.headers.origin, system });
    const say = script(system, messages);
    const delta = typeof say === "string" ? { content: say } : { tool_calls: [say].flat().map((one, index) => ({ index, id: `c${modelCalls.length}-${index}`, type: "function", function: { name: one.name, arguments: JSON.stringify(one.args) } })) };
    response.writeHead(200, { ...headers, "Content-Type": "text/event-stream" });
    response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\n`);
    response.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: typeof say === "string" ? "stop" : "tool_calls" }] })}\n\ndata: [DONE]\n\n`);
  }).listen(8199, "127.0.0.1");
  browser = await Browser.open();
});
after(async () => { await browser?.close(); model?.close(); server?.kill(); });

test("nothing is asked of a shop before the visitor says yes", async () => {
  await home();
  assert.equal(await browser.run(`performance.getEntriesByType("resource").filter((r) => /:810[234]/.test(r.name)).length`), 0);
});

test("the home page leads to an order", async () => {
  await browser.go("http://127.0.0.1:8101/");
  await browser.run(click(".end button.go"));
  await browser.until(`document.body.classList.contains("ready") && !document.querySelector('.step[data-step="who"]').hidden`);
});

test("Miu's chat opens and closes on the same page", async () => {
  for (const page of ["", "shops.html", "order.html"]) {
    await browser.go(`http://127.0.0.1:8101/${page}`);
    await browser.until(`document.querySelector("#chat #miu")`);
    await browser.run(click("#miu"));
    await browser.until(`document.querySelector("#agent-app").dataset.key === "missing"`);
    assert.equal(await browser.run("location.pathname"), `/${page}`);
    assert.equal(await browser.run(`document.querySelector("#miu").hidden`), true);
    await browser.run(click("#chat-close"));
    assert.equal(await browser.run(`document.querySelector("#assistant").hidden && !document.querySelector("#miu").hidden`), true);
  }
});

test("clicking the water adds shops one by one, then starts again", async () => {
  {
    await browser.go("http://127.0.0.1:8101/");
    const totals = [];
    for (let i = 0; i < 4; i += 1) { await browser.run(click("#tank")); totals.push(await browser.run(text("#count"))); }
    assert.deepEqual(totals.slice(0, 3), ["270", "380", "520"]);
    await browser.until(`document.querySelector("#count").textContent === "120"`);
  }
});

test("an order started in the chat shows on the home page's fish", async () => {
  await browser.go("http://127.0.0.1:8101/");
  await browser.run(`import("/app.js").then(({ App }) => App.page.start({ item: "TOTE", quantity: 40 }))`);
  assert.match(await browser.run(text("#line")), /Your order: 40 tote bags\. Still 160 to go/);
});

test("the back arrow goes to the first step, then home", async () => {
  await home();
  await browser.run(click("#back"));
  assert.equal(await browser.run(`document.querySelector('.step[data-step="what"]').hidden`), false);
  await browser.run(click("#back"));
  await browser.until(`location.pathname === "/"`);
});

test("boxes: three pledges reach the minimum and the order is placed", async () => {
  await home();
  await askAll();
  assert.match(await browser.run(text("#live")), /520 of 500.*Minimum reached/);
  await browser.run(click('#action [data-do="order"]'));
  const shop = await browser.page(":8105");
  await browser.until(`document.querySelectorAll(".order-buttons button").length === 2`, 10000, shop);
  assert.match(await browser.run(text(".order-lines"), shop), /You120.*Little Kiln150.*Suds Club110.*Paperback Alley140/);
  await browser.run(click(".order-buttons button"), shop);
  await browser.until(`document.body.dataset.mood === "ordered"`);
  assert.match(await browser.run(text("#end")), /You pay \$57\.60.*\$132\.00.*Reference BB-[0-9A-F]{8}/);
});

test("cancelling at the supplier orders nothing", async () => {
  await home();
  await askAll();
  await browser.run(click('#action [data-do="order"]'));
  const shop = await browser.page(":8105/order");
  await browser.until(`document.querySelectorAll(".order-buttons button").length === 2`, 10000, shop);
  await browser.run(click(".order-buttons .plain"), shop);
  await browser.wait(600);
  assert.equal(await browser.run("document.body.dataset.mood"), "quorum");
});

test("tote bags: one shop says no, and the group still makes it", async () => {
  await home();
  await choose("TOTE", 40);
  await askAll();
  assert.equal(await browser.run(`document.querySelector("#ticket-kiln").dataset.status`), "out");
  assert.match(await browser.run(text("#live")), /210 of 200/);
});

test("wrap: not enough, so nobody pays", async () => {
  await home();
  await choose("WRAP", 20);
  await askAll();
  assert.match(await browser.run(text("#action")), /35 short/);
  await browser.run(click('#action [data-do="release"]'));
  assert.equal(await browser.run("document.body.dataset.mood"), "lapsed");
  assert.match(await browser.run(text("#end")), /nobody pays/);
});

test("499 is not enough, 500 is", async () => {
  await home();
  await choose("BOX", 99);
  await askAll();
  assert.match(await browser.run(text("#live")), /499 of 500.*1 to go/);
  await browser.run(click('#action [data-do="fill"]'));
  assert.match(await browser.run(text("#live")), /500 of 500.*Minimum reached/);
});

test("a made-up pledge is refused by the page and by the supplier", async () => {
  await home();
  const page = await browser.run(`import("/app.js").then(({ App }) => App.page.addPledge({ shop: "little_kiln", code: "KILN-900-BOX-" + App.page.round + "-ZZZZZZZZ-AAAAAAAAAAAA" }))`);
  assert.equal(page.ok, false);
  const order = { item: "BOX", quantity: 120, round: "7K2MQ4", codes: ["KILN-900-BOX-7K2MQ4-ZZZZZZZZ-AAAAAAAAAAAA"], confirm: true };
  const send = (headers) => fetch("http://127.0.0.1:8105/api/order", { method: "POST", headers, body: JSON.stringify(order) }).then((r) => r.json());
  assert.match((await send({ Origin: "http://127.0.0.1:8105" })).reason, /signature does not match/);
  assert.match((await send({ Origin: "http://127.0.0.1:8101" })).reason, /our own window/);
});

test("a pledge from another round is refused, and so is the same shop twice", async () => {
  const pledge = await (await fetch("http://127.0.0.1:8102/api/pledge?item=BOX&round=AAAAAA")).json();
  const send = (round, codes) => fetch("http://127.0.0.1:8105/api/order", { method: "POST", headers: { Origin: "http://127.0.0.1:8105" }, body: JSON.stringify({ item: "BOX", quantity: 400, round, codes, confirm: true }) }).then((r) => r.json());
  assert.match((await send("BBBBBB", [pledge.code])).reason, /another order/);
  assert.match((await send("AAAAAA", [pledge.code, pledge.code])).reason, /twice/);
});

test("the agents do the whole job across five sites, with consent each time", async () => {
  await home();
  await browser.run(`sessionStorage.setItem("nsweb-byok-tab-key", "test-key"); sessionStorage.setItem("nsweb-byok-model", "stand-in"); sessionStorage.setItem("nsweb-byok-router", "http://127.0.0.1:8199/v1")`);
  await home();
  await browser.run(`document.querySelector("#miu").click()`);
  await browser.until(`document.querySelector("#ns-input")`);
  await browser.until(text("#assistant-status").replace(' || ""', '') + ` === "Ready."`);
  const send = (words) => browser.run(`(() => { const i = document.querySelector("#ns-input"); i.value = ${JSON.stringify(words)}; i.dispatchEvent(new Event("input", { bubbles: true })); [...document.querySelectorAll("#agent-app button")].find((b) => b.textContent.trim() === "Send").click(); })()`);
  const consents = [];
  const allow = async () => {
    await browser.until(`document.querySelector('.ns-consent-actions [data-d="allow"]')`, 20000);
    consents.push(await browser.run(`document.querySelector('.ns-consent-actions').closest(".ns-consent").textContent`));
    await browser.run(`document.querySelector('.ns-consent-actions [data-d="allow"]').click()`);
  };
  await send("I need 120 shipping boxes");
  await allow(); await allow(); await allow();
  await browser.until(`/520 of 500/.test(${text("#live")})`, 30000);
  await browser.until(`/We made it/.test(${text("#ns-msgs")})`, 20000);
  assert.match(consents.join(), /Little Kiln[\s\S]*Suds Club[\s\S]*Paperback Alley/);
  assert.ok(!/120/.test(consents.join().replace(/[\d.]+:\d+/g, "").replace(/~?[\d,]+ tokens/g, "")), "the shops are not told how many the visitor wants");
  await send("order it");
  await allow();
  await browser.until(`document.querySelector('.ns-consent-actions [data-d="open"]')`, 20000);
  await browser.run(`document.querySelector('.ns-consent-actions [data-d="open"]').click()`);
  const shop = await browser.page(":8105/bridge");
  await browser.until(`document.querySelectorAll(".order-buttons button").length === 2`, 15000, shop);
  await browser.run(click(".order-buttons button"), shop);
  await browser.until(`document.body.dataset.mood === "ordered"`, 30000);
  // Every model call came from the visitor's page. No shop ever made one or saw the key.
  assert.deepEqual([...new Set(modelCalls.map((c) => c.origin))], ["http://127.0.0.1:8101"]);
});
