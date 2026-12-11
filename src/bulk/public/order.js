// The supplier's checkout. Used by agents (through the bridge) and by the plain order
// page, so both follow the same rules.
const ROOT = new URL("./", import.meta.url);
const SHOPS = {
  KILN: { name: "Little Kiln", color: "#e4572e" },
  SUDS: { name: "Suds Club", color: "#ef86b3" },
  STACKS: { name: "Paperback Alley", color: "#e2a21b" },
};
const COLORS = { l: "#edc88f", d: "#d09a58", t: "#fff3d6", w: "#f4ead2", h: "#c8ad7a", g: "#9cc3a0", s: "#cfe3cd", k: "#2b1c0c", p: "#ee8f86" };
const PICTURES = {
  BOX: ["..lllllttlllll..", ".llllllttllllll.", "lllllllttlllllll", "dddddddttddddddd", "dddddddttddddddd", "dddddddddddddddd", "ddddkddddddkdddd", "ddddkddddddkdddd", "dddpdkddddkdpddd", "ddddddkkkkdddddd", "dddddddddddddddd", "dddddddddddddddd"],
  TOTE: ["....hhhhhhhh....", "...hh......hh...", "...h........h...", "..wwwwwwwwwwww..", "..wwwwwwwwwwww..", "..wwkwwwwwwkww..", "..wwkwwwwwwkww..", "..wpwkwwwwkwpw..", "..wwwwkkkkwwww..", "..wwwwwwwwwwww..", "..wwwwwwwwwwww..", "..wwwwwwwwwwww.."],
  WRAP: ["....ssssssss....", "..sssskkkkssss..", "..gssssssssssg..", "..gggggggggggg..", "..gggggggggggg..", "..ggkggggggkgg..", "..ggkggggggkgg..", "..gpgkggggkgpg..", "..ggggkkkkgggg..", "..gggggggggggg..", "..gggggggggggg..", "....gggggggg...."],
};
const money = (cents) => `$${(cents / 100).toFixed(2)}`;

function make(tag, text = "", className = "", ...children) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  element.append(...children);
  return element;
}

function picture(item) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 12");
  svg.setAttribute("aria-hidden", "true");
  (PICTURES[item] || PICTURES.BOX).forEach((line, y) => [...line].forEach((mark, x) => {
    if (mark === ".") return;
    const square = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    for (const [key, value] of Object.entries({ x, y, width: 1.03, height: 1.03, fill: COLORS[mark] })) square.setAttribute(key, value);
    svg.append(square);
  }));
  return svg;
}

async function send(order, confirm) {
  const response = await fetch(new URL("api/order", ROOT), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...order, confirm }),
  });
  return response.json();
}

export async function confirmOrder(order, caller) {
  const sheet = document.createElement("link");
  sheet.rel = "stylesheet";
  sheet.href = new URL("styles.css", ROOT).href;
  document.head.append(sheet);
  document.title = "Bulk Brothers: checkout";
  document.body.className = "order-window";
  const box = make("main", "", "order");
  const show = (...parts) => box.replaceChildren(make("p", "Bulk Brothers", "order-brand"), ...parts);
  const message = (title, ...words) => show(make("div", "", "order-message", picture(order.item), make("h1", title), ...words.map((text) => make("p", text))));
  message("One moment", "We’re checking with each shop.");
  document.body.replaceChildren(box);

  const check = await send(order, false).catch(() => null);
  if (!check?.ok) {
    const reason = check?.reason || "We could not be reached. Please try again.";
    message("We can’t take this order", reason);
    return { ok: false, reason };
  }
  const { product, quantity, lines, total } = check;
  const others = lines.map((entry) => ({ ...(SHOPS[entry.shop] || { name: entry.shop, color: "#999" }), quantity: entry.quantity }));
  const group = [{ name: "You", color: "#2038d8", quantity }, ...others];
  let host = "another site";
  try { host = new URL(caller).host; } catch { /* Opened directly. */ }

  const title = make("h1", "Check your order");
  title.tabIndex = -1;
  const bar = make("div", "", "order-bar");
  bar.setAttribute("aria-hidden", "true");
  const list = make("ul", "", "order-lines");
  for (const buyer of group) {
    const piece = make("i");
    piece.style.cssText = `flex:${buyer.quantity};background:${buyer.color}`;
    bar.append(piece);
    const row = make("li", "", buyer.name === "You" ? "you" : "", make("i"), make("span", buyer.name), make("b", String(buyer.quantity)), make("span", money(buyer.quantity * product.priceCents)));
    row.firstChild.style.background = buyer.color;
    list.append(row);
  }
  const price = quantity * product.priceCents;
  const alone = quantity * product.looseCents;
  const line = (label, value, className = "") => make("p", "", className, make("span", label), make("span", value));
  const confirm = make("button", "Place the order");
  const cancel = make("button", "Cancel", "plain");
  show(
    title,
    make("p", `You came from ${host}. Please check that everything is right.`, "order-intro"),
    make("div", "", "order-columns",
      make("section", "", "order-card",
        make("h2", "Your group"),
        make("p", `${others.length + 1} shops are buying ${total} ${product.name} together. Each one pays its own share.`),
        bar,
        make("p", `${total} of ${product.minimum} needed. The group is big enough!`, "order-total"),
        list),
      make("section", "", "order-card order-pay",
        make("div", "", "order-product", picture(order.item), make("div", "", "", make("h2", `${quantity} ${product.name}`), make("p", product.detail || ""))),
        line("Usual price", money(alone), "was"),
        line("Group price", `${quantity} × ${money(product.priceCents)}`),
        line("You save", money(alone - price), "save"),
        line("You pay", money(price), "sum"),
        make("div", "", "order-buttons", confirm, cancel),
        make("p", "This is a demo. You won’t be charged.", "order-note"))),
  );
  title.focus();
  return new Promise((resolve) => {
    cancel.onclick = () => {
      message("Order cancelled", "Nothing was ordered and nobody pays.");
      resolve({ ok: false, reason: "The visitor cancelled in our window. Nothing was ordered." });
    };
    confirm.onclick = async () => {
      confirm.disabled = cancel.disabled = true;
      confirm.textContent = "Placing the order…";
      const done = await send(order, true).catch(() => null);
      if (!done) {
        message("We lost the connection", "We don’t know if the order went through. Please don’t order again.");
        resolve({ ok: false, reason: "The connection dropped after the visitor confirmed. The outcome is unknown: do not repeat the order." });
        return;
      }
      if (!done.ok) {
        message("We can’t take this order", done.reason);
        resolve({ ok: false, reason: done.reason });
        return;
      }
      message("Thank you!", `Your ${quantity} ${product.name} are ordered. You pay ${money(price)}.`, `Order number ${done.reference}. This window closes by itself.`);
      box.classList.add("done");
      resolve({ ok: true, reference: done.reference, total: done.total, item: order.item, round: order.round });
    };
  });
}
