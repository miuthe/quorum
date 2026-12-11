// The order page. Buttons and agents call the same methods, so they follow one set of rules.
import { Pond } from "./fish.js";
import { say } from "./chat.js";
import { art } from "./miu.js";
import { ActionBridgeClient } from "./runtime/action-transport.js";

const SUPPLIER = "__BULK__";
export const SHOPS = {
  kiln: { network: "little_kiln", code: "KILN", name: "Little Kiln", sells: "cups and bowls", origin: "__KILN__", color: "#e4572e" },
  suds: { network: "suds_club", code: "SUDS", name: "Suds Club", sells: "soap", origin: "__SUDS__", color: "#ef86b3" },
  stacks: { network: "paperback_alley", code: "STACKS", name: "Paperback Alley", sells: "old books", origin: "__STACKS__", color: "#e2a21b" },
};
const YOU = "#fff";
const DEFAULTS = { BOX: 120, TOTE: 40, WRAP: 20 };
const $ = (selector) => document.querySelector(selector);
const money = (cents) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function newRound() {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return [...crypto.getRandomValues(new Uint8Array(6))].map((value) => letters[value % letters.length]).join("");
}

class Page {
  constructor(catalog) {
    this.catalog = catalog;
    this.version = 0;
    // On the home page there is only the chat: the order lives here, and that page draws it.
    this.view = Boolean($("#panel"));
    if (!this.view) { this.reset("BOX", DEFAULTS.BOX); setInterval(() => this.expire(), 2000); return; }
    this.pond = new Pond($("#pond"), $("#fish-zone"), { labels: $("#labels") });
    const query = new URLSearchParams(location.search);
    const item = catalog.items.find((entry) => entry.id === query.get("item"));
    const quantity = Number(query.get("quantity"));
    const chosen = Boolean(item) && Number.isInteger(quantity) && quantity >= 1 && quantity <= item.minimum;
    this.reset(item ? item.id : "BOX", chosen ? quantity : DEFAULTS[item ? item.id : "BOX"]);
    this.step = chosen ? "who" : "what";
    this.bind();
    this.render();
    setInterval(() => this.expire(), 2000);
  }

  get product() { return this.catalog.items.find((item) => item.id === this.item); }
  get joined() { return Object.values(this.shops).filter((shop) => shop.status === "in"); }
  get total() { return this.quantity + this.joined.reduce((sum, shop) => sum + shop.quantity, 0); }
  get missing() { return Math.max(0, this.product.minimum - this.total); }
  get asked() { return Object.values(this.shops).every((shop) => ["in", "out", "skipped"].includes(shop.status)); }

  reset(item, quantity) {
    this.item = item;
    this.quantity = quantity;
    this.round = newRound();
    this.order = null;
    this.lapsed = false;
    this.shops = Object.fromEntries(Object.keys(SHOPS).map((id) => [id, { id, status: "idle" }]));
  }

  // --- What agents and buttons can do -------------------------------------

  state() {
    return {
      items: this.catalog.items.map((item) => ({ item: item.id, name: item.name, minimum: item.minimum, price: money(item.priceCents), priceAlone: money(item.looseCents) })),
      round: this.round, item: this.item, name: this.product.name, minimum: this.product.minimum,
      yourQuantity: this.quantity, total: this.total, missing: this.missing, minimumReached: this.missing === 0,
      pledges: Object.entries(this.shops).map(([id, shop]) => ({
        shop: SHOPS[id].network, name: SHOPS[id].name, link: `${SHOPS[id].origin}/`,
        status: { in: "joined", out: "not this time", skipped: "not asked", idle: "not asked yet", asking: "being asked", lapsed: "expired" }[shop.status],
        ...(shop.status === "in" ? { quantity: shop.quantity, code: shop.code } : {}),
      })),
      supplier: { name: this.catalog.supplier, link: `${SUPPLIER}/` },
      order: this.order, note: this.catalog.note, version: this.version,
    };
  }

  start({ item, quantity }) {
    const product = this.catalog.items.find((entry) => entry.id === item);
    if (!product) return { ok: false, reason: "That item is not in the supplier's catalog." };
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > product.minimum) {
      return { ok: false, reason: `Choose a quantity from 1 to ${product.minimum}.` };
    }
    if (item !== this.item || this.order || this.lapsed) this.reset(item, quantity);
    this.quantity = quantity;
    this.step = "who";
    this.render();
    return { ok: true, ...this.state() };
  }

  /** The page never takes a quantity from a model. It asks the shop that signed the code. */
  async addPledge({ shop: network, code }) {
    const id = Object.keys(SHOPS).find((key) => SHOPS[key].network === network);
    if (!id) return { ok: false, reason: "That shop is not listed here." };
    const round = this.round;
    let pledge;
    try {
      pledge = await (await fetch(`${SHOPS[id].origin}/api/verify?code=${encodeURIComponent(code)}`)).json();
    } catch {
      return { ok: false, reason: `${SHOPS[id].name} could not be reached to check the code.` };
    }
    if (!pledge.ok) return { ok: false, reason: pledge.reason };
    if (round !== this.round || pledge.round !== this.round || pledge.item !== this.item) {
      return { ok: false, reason: "That pledge is for another group order." };
    }
    if (this.order) return { ok: false, reason: "This order is already placed." };
    this.shops[id] = { id, status: "in", quantity: pledge.quantity, code, expires: pledge.expires };
    this.render();
    return { ok: true, ...this.state() };
  }

  async showOrder({ reference }) {
    const query = new URLSearchParams({ round: this.round, item: this.item, total: this.total, reference });
    let check;
    try { check = await (await fetch(`${SUPPLIER}/api/order?${query}`)).json(); } catch { check = null; }
    if (!check) return { ok: false, reason: "The supplier could not be reached to check the reference." };
    if (!check.ok) return { ok: false, reason: "The supplier does not recognise that reference for this order." };
    this.order = { reference, total: this.total, yourQuantity: this.quantity, yourPrice: money(this.quantity * this.product.priceCents) };
    this.render();
    return { ok: true, ...this.state() };
  }

  // --- The visitor's own path, with no AI key ------------------------------

  async ask(id) {
    const round = this.round;
    this.shops[id].status = "asking";
    this.render();
    let answer;
    const bridge = new ActionBridgeClient(`${SHOPS[id].origin}/bridge/action-bridge.html`, SHOPS[id].name);
    try {
      await bridge.connect();
      answer = await bridge.request("execute", { name: "ask_pledge", args: { item: this.item, round }, requestId: crypto.randomUUID() });
    } catch (error) {
      console.error(error);
      answer = { ok: false, unreachable: true };
    } finally { bridge.dispose(); }
    if (round !== this.round) return;
    if (answer.ok) {
      const added = await this.addPledge({ shop: SHOPS[id].network, code: answer.code });
      if (!added.ok) this.shops[id] = { id, status: "out", why: added.reason };
    } else {
      this.shops[id] = { id, status: "out", why: answer.unreachable ? "Couldn't reach them." : "" };
    }
    if (this.shops[id].status === "asking") this.shops[id].status = "out";
    this.render();
  }

  openOrder() {
    const query = new URLSearchParams({ item: this.item, quantity: this.quantity, round: this.round });
    for (const shop of this.joined) query.append("code", shop.code);
    if (!window.open(`${SUPPLIER}/order.html?${query}`, "quorum-order", "popup,width=980,height=860")) {
      this.say("Your browser blocked the window. Please allow it and try again.");
    }
  }

  expire() {
    if (this.order || this.lapsed) return;
    const now = Date.now();
    const late = this.joined.filter((shop) => shop.expires <= now);
    if (!late.length) return;
    for (const shop of late) shop.status = "lapsed";
    this.letGo();
  }

  letGo() {
    this.lapsed = true;
    this.render();
  }

  // --- Drawing --------------------------------------------------------------

  bind() {
    const choices = $("#choices");
    for (const item of this.catalog.items) {
      const label = document.createElement("label");
      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "item";
      radio.value = item.id;
      const name = document.createElement("b");
      name.textContent = item.name;
      const facts = document.createElement("span");
      facts.textContent = `${money(item.priceCents)} each, sold from ${item.minimum}`;
      label.append(radio, name, facts);
      choices.append(label);
    }
    const chosen = () => choices.querySelector("input:checked").value;
    const preview = (quantity) => {
      const id = chosen();
      const item = this.catalog.items.find((entry) => entry.id === id);
      for (const field of [$("#quantity"), $("#slide")]) { field.max = item.minimum; field.value = quantity; }
      const number = Math.max(0, Math.min(item.minimum, Math.round(Number(quantity)) || 0));
      this.drawFish(item, number, id === this.item ? this.shops : {});
    };
    choices.onchange = () => preview(DEFAULTS[chosen()]);
    $("#quantity").oninput = () => preview($("#quantity").value);
    $("#slide").oninput = () => preview($("#slide").value);
    $("#what").onsubmit = (event) => {
      event.preventDefault();
      this.start({ item: choices.querySelector("input:checked").value, quantity: Number($("#quantity").value) });
      this.focusHeading();
    };
    $("#tickets").onclick = (event) => {
      const button = event.target.closest("button[data-shop]");
      if (button) this.ask(button.dataset.shop);
    };
    $("#panel").addEventListener("click", (event) => {
      const what = event.target.closest("button[data-do]")?.dataset.do;
      if (what === "order") this.openOrder();
      if (what === "fill") this.start({ item: this.item, quantity: this.quantity + this.missing });
      if (what === "release") { this.letGo(); this.focusHeading(); }
      if (what === "change") this.choose();
      if (what === "again") { this.reset(this.item, DEFAULTS[this.item]); this.choose(); }
    });
    $("#steps").onclick = (event) => {
      const step = event.target.closest("button")?.dataset.step;
      if (step === "what") this.choose();
      if (step === "who") { this.step = "who"; this.render(); this.focusHeading(); }
    };
    $("#back").addEventListener("click", (event) => {
      if (!this.order && !this.lapsed && this.step === "what") return; // an ordinary link home
      event.preventDefault();
      if (this.order || this.lapsed) this.reset(this.item, DEFAULTS[this.item]);
      this.choose();
    });
    addEventListener("message", (event) => {
      if (event.origin !== SUPPLIER || event.data?.type !== "quorum-order") return;
      if (event.data.result?.ok) this.showOrder({ reference: event.data.result.reference });
    });
  }

  choose() {
    this.step = "what";
    this.render();
    this.focusHeading();
  }

  focusHeading() { $("#panel .step:not([hidden]) h1")?.focus({ preventScroll: true }); }

  say(words) { say(words); }

  render() {
    this.version += 1;
    dispatchEvent(new CustomEvent("quorum-change", { detail: this }));
    if (!this.view) return;
    const product = this.product;
    const reached = this.missing === 0;
    const view = this.order || this.lapsed ? "end" : this.step;
    document.body.dataset.mood = this.order ? "ordered" : this.lapsed ? "lapsed" : reached ? "quorum" : "waiting";
    for (const step of document.querySelectorAll("#panel .step")) step.hidden = step.dataset.step !== view;
    for (const mark of document.querySelectorAll("#steps button")) {
      if (mark.dataset.step === view) mark.setAttribute("aria-current", "step");
      else mark.removeAttribute("aria-current");
      mark.disabled = view === "end" || mark.dataset.step === "end" || mark.dataset.step === view;
    }

    for (const radio of document.querySelectorAll("#choices input")) radio.checked = radio.value === this.item;
    for (const field of [$("#quantity"), $("#slide")]) { field.max = product.minimum; field.value = this.quantity; }
    $("#summary").textContent = `You need ${this.quantity}. The supplier only sells ${product.minimum} or more, so let’s find other shops that want ${product.name}.`;
    $("#privacy").textContent = `We tell them the product and an order code (${this.round}). We don’t tell them how many you want.`;

    this.renderShops();
    this.drawFish(product, this.quantity, this.shops);
    this.pond.setMood(this.lapsed ? "lapsed" : reached ? "quorum" : "waiting");
    $("#alone").textContent = money(this.quantity * product.looseCents);
    $("#shared").textContent = money(this.quantity * product.priceCents);
    this.renderAction(product, reached);

    const last = this.joined.at(-1);
    this.say(this.order ? "We did it!" : this.lapsed ? "Nobody paid. Phew." : reached ? "Look how big we are!"
      : this.asked ? "Hm. Too few of us." : last ? `${SHOPS[last.id].name} is in!` : "");
    const live = this.lapsed ? "The group order was let go. Nobody pays." : `${this.total} of ${product.minimum} ${product.name}. ${reached ? "Minimum reached." : `${this.missing} to go.`}`;
    if ($("#live").textContent !== live) $("#live").textContent = live;
  }

  /** The fish, its labels and the count. */
  drawFish(product, quantity, shops) {
    const share = (number) => number / product.minimum;
    const parts = [{ id: "you", color: YOU, share: share(quantity) }];
    const names = [["you", "You", quantity]];
    const sources = {};
    let total = quantity;
    for (const [id, shop] of Object.entries(shops)) {
      if (shop.status !== "in" && shop.status !== "lapsed") continue;
      total += shop.quantity;
      parts.push({ id, color: SHOPS[id].color, share: share(shop.quantity) });
      names.push([id, SHOPS[id].name, shop.quantity]);
      const box = $(`#ticket-${id}`)?.getBoundingClientRect();
      if (box?.width) sources[id] = { x: box.right, y: box.top + box.height / 2 };
    }
    if (total < product.minimum && !this.lapsed) names.push(["missing", "missing", product.minimum - total]);
    $("#labels").replaceChildren(...names.map(([part, name, number]) => {
      const label = document.createElement("span");
      label.dataset.part = part;
      const count = document.createElement("b");
      count.textContent = number;
      label.append(count, name);
      return label;
    }));
    this.pond.fill(parts, sources);
    $("#count").textContent = total;
    $("#of").textContent = `of ${product.minimum} ${product.name}`;
  }

  renderShops() {
    const focus = document.activeElement?.closest?.(".shop")?.id;
    $("#tickets").replaceChildren(...Object.entries(this.shops).map(([id, shop]) => {
      const info = SHOPS[id];
      const row = document.createElement("li");
      row.className = `shop ${id}`;
      row.id = `ticket-${id}`;
      row.dataset.status = shop.status;
      row.tabIndex = -1;
      const who = document.createElement("div");
      const name = document.createElement("a");
      name.href = `${info.origin}/`;
      name.target = "_blank";
      name.rel = "noopener";
      name.textContent = info.name;
      name.title = new URL(info.origin).host;
      const note = document.createElement("small");
      note.textContent = shop.status === "out" ? shop.why || "No, not this time." : shop.status === "in" ? "Yes, if the group is big enough." : `Sells ${info.sells}`;
      who.append(name, note);
      row.append(art(id), who);
      if (shop.status === "idle" || shop.status === "out") {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = shop.status === "out" ? "Ask again" : "Ask";
        button.className = shop.status === "out" ? "quiet" : "yes";
        button.dataset.shop = id;
        button.setAttribute("aria-label", `${button.textContent} ${info.name}`);
        row.append(button);
      } else {
        const answer = document.createElement("strong");
        answer.textContent = shop.status === "asking" ? "asking" : `+${shop.quantity}`;
        row.append(answer);
      }
      return row;
    }));
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }

  renderAction(product, reached) {
    const parts = [];
    const text = (words, className = "") => {
      const p = document.createElement("p");
      p.textContent = words;
      p.className = className;
      parts.push(p);
    };
    const button = (label, what, className = "go") => {
      const element = document.createElement("button");
      element.type = "button";
      element.textContent = label;
      element.dataset.do = what;
      element.className = className;
      parts.push(element);
    };
    const yours = money(this.quantity * product.priceCents);
    const alone = money(this.quantity * product.looseCents);
    if (this.order) {
      $("#end-title").textContent = "Ordered.";
      text(`You pay ${yours} for your ${this.quantity} ${product.name}. On your own they would cost ${alone}.`);
      const list = document.createElement("ul");
      list.className = "receipt";
      for (const [who, number] of [["You", this.quantity], ...this.joined.map((shop) => [SHOPS[shop.id].name, shop.quantity])]) {
        const line = document.createElement("li");
        for (const words of [who, number, money(number * product.priceCents)]) {
          const cell = document.createElement("span");
          cell.textContent = words;
          line.append(cell);
        }
        list.append(line);
      }
      parts.push(list);
      text(`Each shop pays its own line. Reference ${this.order.reference}.`, "fine");
      button("Start another order", "again");
    } else if (this.lapsed) {
      $("#end-title").textContent = "Cancelled.";
      text(`The group was too small to buy ${product.minimum} ${product.name}. The order is cancelled and nobody pays.`);
      button("Try again", "again");
    } else if (reached) {
      text("The group is big enough. Everyone gets the low price.", "good");
      button("Check and order", "order");
    } else if (this.asked) {
      text(`${this.missing} short. Take more yourself, or cancel: nobody pays.`);
      if (this.quantity + this.missing <= product.minimum) button(`Take ${this.missing} more`, "fill");
      button("Cancel the order", "release", "quiet");
    }
    (this.order || this.lapsed ? $("#end") : $("#action")).replaceChildren(...parts);
  }
}

export class App {
  static page = null;
}

async function load() {
  const fallback = await fetch(`${SUPPLIER}/catalog.json`);
  return fallback.json();
}

try {
  App.page = new Page(await load());
  document.body.classList.add("ready");
} catch (error) {
  console.error(error);
  for (const spot of document.querySelectorAll("#of, #live")) spot.textContent = "The supplier's site is not answering. Please reload in a minute.";
}
